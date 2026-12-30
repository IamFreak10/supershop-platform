import { Inject, Injectable } from '@nestjs/common';
import type {
  CreatePosConnectionRequest,
  PosImportRequest,
  PosImportRowError,
} from '@supershop/contracts';
import {
  and,
  branches,
  branchProducts,
  externalProductMappings,
  inventoryBalances,
  inventoryTransactions,
  posConnections,
  posSyncJobs,
  products,
  productVariants,
  eq,
  inArray,
  sql,
  type Database,
  type DatabaseConnection,
} from '@supershop/database';
import { DomainError } from '../../common/errors/domain-error';
import { AuditService } from '../audit/audit.module';
import { DATABASE_CONNECTION } from '../database/database.module';
import type { TenantContext } from '../tenancy/tenancy.types';
import { parseCsvText, sha256Text, validateRequiredHeaders } from './pos-csv';

type SyncJobType = 'products_import' | 'stock_import';

interface ImportPreview {
  dryRun: boolean;
  recordsTotal: number;
  recordsSuccess: number;
  recordsFailed: number;
  errors: PosImportRowError[];
  previewRows: Array<Record<string, string>>;
  idempotentReplay?: boolean;
  jobId?: string;
}

@Injectable()
export class PosService {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection,
    private readonly auditService: AuditService,
  ) {}

  async listConnections(ctx: TenantContext) {
    const items = await this.dbConn.db
      .select({
        id: posConnections.id,
        branchId: posConnections.branchId,
        providerName: posConnections.providerName,
        connectionType: posConnections.connectionType,
        status: posConnections.status,
        lastSyncedAt: posConnections.lastSyncedAt,
        createdAt: posConnections.createdAt,
        updatedAt: posConnections.updatedAt,
      })
      .from(posConnections)
      .where(eq(posConnections.tenantId, ctx.tenantId));
    return { items };
  }

  async createConnection(
    ctx: TenantContext,
    input: CreatePosConnectionRequest,
    ipAddress?: string,
  ) {
    if (input.branchId) await this.assertBranchInTenant(ctx.tenantId, input.branchId);

    const [connection] = await this.dbConn.db
      .insert(posConnections)
      .values({
        tenantId: ctx.tenantId,
        branchId: input.branchId ?? null,
        providerName: input.providerName,
        connectionType: input.connectionType,
        status: 'active',
        encryptedCredentials: null,
      })
      .onConflictDoUpdate({
        target: [posConnections.tenantId, posConnections.providerName, posConnections.branchId],
        set: { connectionType: input.connectionType, status: 'active', updatedAt: new Date() },
      })
      .returning();
    if (!connection) throw new Error('Failed to create POS connection.');

    await this.auditService.record({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: 'pos.connection.created',
      entityType: 'pos_connection',
      entityId: connection.id,
      afterData: {
        providerName: connection.providerName,
        connectionType: connection.connectionType,
        branchId: connection.branchId,
      },
      ipAddress,
    });

    return {
      id: connection.id,
      branchId: connection.branchId,
      providerName: connection.providerName,
      connectionType: connection.connectionType,
      status: connection.status,
      lastSyncedAt: connection.lastSyncedAt,
    };
  }

  async testConnection(ctx: TenantContext, connectionId: string) {
    const [connection] = await this.dbConn.db
      .select({
        id: posConnections.id,
        connectionType: posConnections.connectionType,
        status: posConnections.status,
      })
      .from(posConnections)
      .where(and(eq(posConnections.id, connectionId), eq(posConnections.tenantId, ctx.tenantId)));
    if (!connection) throw DomainError.notFound('POS connection not found.');
    return {
      id: connection.id,
      ok: connection.status !== 'disabled',
      connectionType: connection.connectionType,
      status: connection.status,
      checkedAt: new Date().toISOString(),
    };
  }

  async listSyncJobs(ctx: TenantContext) {
    const items = await this.dbConn.db
      .select({
        id: posSyncJobs.id,
        posConnectionId: posSyncJobs.posConnectionId,
        branchId: posSyncJobs.branchId,
        jobType: posSyncJobs.jobType,
        status: posSyncJobs.status,
        recordsTotal: posSyncJobs.recordsTotal,
        recordsSuccess: posSyncJobs.recordsSuccess,
        recordsFailed: posSyncJobs.recordsFailed,
        errorSummary: posSyncJobs.errorSummary,
        startedAt: posSyncJobs.startedAt,
        completedAt: posSyncJobs.completedAt,
        createdAt: posSyncJobs.createdAt,
      })
      .from(posSyncJobs)
      .where(eq(posSyncJobs.tenantId, ctx.tenantId))
      .orderBy(sql`${posSyncJobs.createdAt} desc`)
      .limit(100);
    return { items };
  }

  async importProducts(ctx: TenantContext, input: PosImportRequest, ipAddress?: string) {
    return this.runImport(ctx, 'products_import', input, ipAddress);
  }

  async importStock(ctx: TenantContext, input: PosImportRequest, ipAddress?: string) {
    return this.runImport(ctx, 'stock_import', input, ipAddress);
  }

  async retrySyncJob(ctx: TenantContext, jobId: string, ipAddress?: string) {
    const [job] = await this.dbConn.db
      .select()
      .from(posSyncJobs)
      .where(and(eq(posSyncJobs.id, jobId), eq(posSyncJobs.tenantId, ctx.tenantId)));
    if (!job) throw DomainError.notFound('POS sync job not found.');
    if (job.status !== 'failed') {
      throw DomainError.conflict('Only failed POS sync jobs can be retried.');
    }
    const payload = (job.payload ?? {}) as Record<string, unknown>;
    const csv = typeof payload.csv === 'string' ? payload.csv : null;
    const branchId = typeof payload.branchId === 'string' ? payload.branchId : job.branchId;
    if (!csv || !branchId) {
      throw DomainError.conflict('The failed sync job has no safe retry payload.');
    }
    if (job.jobType === 'products_import') {
      return this.importProducts(ctx, { branchId, csv, dryRun: false }, ipAddress);
    }
    if (job.jobType === 'stock_import') {
      return this.importStock(ctx, { branchId, csv, dryRun: false }, ipAddress);
    }
    throw DomainError.conflict('This POS sync job type cannot be retried.');
  }

  private async runImport(
    ctx: TenantContext,
    jobType: SyncJobType,
    input: PosImportRequest,
    ipAddress?: string,
  ): Promise<ImportPreview & { job: Record<string, unknown> }> {
    await this.assertBranchInTenant(ctx.tenantId, input.branchId);

    if (input.idempotencyKey) {
      const [existing] = await this.dbConn.db
        .select()
        .from(posSyncJobs)
        .where(
          and(
            eq(posSyncJobs.tenantId, ctx.tenantId),
            eq(posSyncJobs.idempotencyKey, input.idempotencyKey),
          ),
        );
      if (existing) {
        const existingPayload = (existing.payload ?? {}) as Record<string, unknown>;
        const preview = (existingPayload.preview ?? {}) as ImportPreview;
        return {
          ...preview,
          idempotentReplay: true,
          jobId: existing.id,
          job: this.formatJob(existing as unknown as Record<string, unknown>),
        };
      }
    }

    const connection = await this.resolveConnection(ctx, input);
    const parsed = parseCsvText(input.csv);
    const required =
      jobType === 'products_import' ? ['external_id', 'sku', 'name', 'price'] : ['quantity'];
    const headerErrors =
      jobType === 'products_import'
        ? validateRequiredHeaders(parsed, required)
        : validateRequiredHeaders(parsed, required);
    if (
      jobType === 'stock_import' &&
      !parsed.headers.includes('sku') &&
      !parsed.headers.includes('external_sku')
    ) {
      headerErrors.push({
        rowNumber: 1,
        field: 'sku',
        reason: 'Missing required CSV header "sku" or "external_sku".',
      });
    }

    const previewRows: Array<Record<string, string>> = [];
    const errors: PosImportRowError[] = [...headerErrors];
    const seenExternalIds = new Set<string>();
    const seenSkus = new Set<string>();

    for (const row of parsed.rows) {
      const values = row.values;
      if (jobType === 'products_import') {
        const externalId = values.external_id ?? '';
        const sku = values.sku ?? '';
        const name = values.name ?? '';
        const price = values.price ?? values.selling_price ?? '';
        if (!externalId)
          errors.push(this.rowError(row.rowNumber, 'external_id', 'External ID is required.'));
        if (!sku) errors.push(this.rowError(row.rowNumber, 'sku', 'SKU is required.'));
        if (!name) errors.push(this.rowError(row.rowNumber, 'name', 'Product name is required.'));
        if (!/^\d+(?:\.\d{1,2})?$/.test(price)) {
          errors.push(
            this.rowError(row.rowNumber, 'price', 'Price must be a non-negative decimal.'),
          );
        }
        if (seenExternalIds.has(externalId)) {
          errors.push(
            this.rowError(row.rowNumber, 'external_id', 'Duplicate external ID in this file.'),
          );
        }
        if (seenSkus.has(sku)) {
          errors.push(this.rowError(row.rowNumber, 'sku', 'Duplicate SKU in this file.'));
        }
        seenExternalIds.add(externalId);
        seenSkus.add(sku);
        if (!errors.some((error) => error.rowNumber === row.rowNumber)) previewRows.push(values);
      } else {
        const sku = values.sku ?? values.external_sku ?? '';
        const quantity = values.quantity ?? '';
        if (!sku) errors.push(this.rowError(row.rowNumber, 'sku', 'SKU is required.'));
        if (!/^(-)?\d+(?:\.\d{1,3})?$/.test(quantity) || toNumber(quantity) < 0) {
          errors.push(
            this.rowError(row.rowNumber, 'quantity', 'Quantity must be a non-negative decimal.'),
          );
        }
        if (seenSkus.has(sku)) {
          errors.push(this.rowError(row.rowNumber, 'sku', 'Duplicate SKU in this file.'));
        }
        seenSkus.add(sku);
        if (!errors.some((error) => error.rowNumber === row.rowNumber)) previewRows.push(values);
      }
    }

    const dryRun = input.dryRun === true;
    const recordsTotal = parsed.rows.length;
    const recordsSuccess = previewRows.length;
    const recordsFailed = recordsTotal - previewRows.length;
    const preview: ImportPreview = {
      dryRun,
      recordsTotal,
      recordsSuccess,
      recordsFailed,
      errors,
      previewRows,
    };

    const [job] = await this.dbConn.db
      .insert(posSyncJobs)
      .values({
        tenantId: ctx.tenantId,
        posConnectionId: connection!.id,
        branchId: input.branchId,
        jobType,
        status: headerErrors.length > 0 ? 'failed' : 'running',
        idempotencyKey: input.idempotencyKey ?? null,
        sourceFileHash: sha256Text(input.csv),
        payload: { csv: input.csv, branchId: input.branchId, dryRun, preview },
        startedAt: new Date(),
        recordsTotal,
        recordsSuccess,
        recordsFailed,
        errorSummary: errors.length > 0 ? { items: errors } : null,
      })
      .returning();

    if (!dryRun && headerErrors.length === 0) {
      let successCount = 0;
      if (jobType === 'products_import') {
        successCount = await this.applyProductRows(
          ctx,
          connection!.id,
          input.branchId,
          previewRows,
        );
      } else {
        successCount = await this.applyStockRows(ctx, connection!.id, input.branchId, previewRows);
      }
      preview.recordsSuccess = successCount;
      preview.recordsFailed = recordsTotal - successCount;
      await this.dbConn.db
        .update(posSyncJobs)
        .set({
          status: 'completed',
          completedAt: new Date(),
          recordsSuccess: successCount,
          recordsFailed: recordsTotal - successCount,
          payload: { csv: input.csv, branchId: input.branchId, dryRun, preview },
          updatedAt: new Date(),
        })
        .where(and(eq(posSyncJobs.id, job!.id), eq(posSyncJobs.tenantId, ctx.tenantId)));

      await this.dbConn.db
        .update(posConnections)
        .set({ lastSyncedAt: new Date(), status: 'active', updatedAt: new Date() })
        .where(
          and(eq(posConnections.id, connection!.id), eq(posConnections.tenantId, ctx.tenantId)),
        );

      await this.auditService.record({
        tenantId: ctx.tenantId,
        actorUserId: ctx.userId,
        action: `pos.import.${jobType}`,
        entityType: 'pos_sync_job',
        entityId: job!.id,
        afterData: {
          branchId: input.branchId,
          recordsTotal,
          recordsSuccess: successCount,
          recordsFailed: recordsTotal - successCount,
          dryRun,
        },
        ipAddress,
      });
    } else if (!dryRun) {
      await this.dbConn.db
        .update(posSyncJobs)
        .set({
          status: headerErrors.length > 0 ? 'failed' : 'completed',
          completedAt: new Date(),
          payload: { csv: input.csv, branchId: input.branchId, dryRun, preview },
          updatedAt: new Date(),
        })
        .where(and(eq(posSyncJobs.id, job!.id), eq(posSyncJobs.tenantId, ctx.tenantId)));
    }

    preview.jobId = job!.id;
    return { ...preview, job: this.formatJob(job as unknown as Record<string, unknown>) };
  }

  private async resolveConnection(ctx: TenantContext, input: PosImportRequest) {
    if (input.posConnectionId) {
      const [connection] = await this.dbConn.db
        .select()
        .from(posConnections)
        .where(
          and(
            eq(posConnections.id, input.posConnectionId),
            eq(posConnections.tenantId, ctx.tenantId),
          ),
        );
      if (!connection) throw DomainError.notFound('POS connection not found.');
      if (connection.branchId && connection.branchId !== input.branchId) {
        throw DomainError.forbidden('POS connection is assigned to another branch.');
      }
      return connection;
    }
    const [connection] = await this.dbConn.db
      .insert(posConnections)
      .values({
        tenantId: ctx.tenantId,
        branchId: input.branchId,
        providerName: 'csv',
        connectionType: 'csv',
        status: 'active',
      })
      .onConflictDoUpdate({
        target: [posConnections.tenantId, posConnections.providerName, posConnections.branchId],
        set: { status: 'active', updatedAt: new Date() },
      })
      .returning();
    if (!connection) throw new Error('Failed to resolve POS connection.');
    return connection;
  }

  private async applyProductRows(
    ctx: TenantContext,
    connectionId: string,
    branchId: string,
    rows: Array<Record<string, string>>,
  ): Promise<number> {
    let success = 0;
    await this.dbConn.db.transaction(async (tx) => {
      for (const values of rows) {
        const sku = values.sku!;
        const externalId = values.external_id!;
        const name = values.name!;
        const price = (values.price ?? values.selling_price)!;
        const [existingVariant] = await tx
          .select()
          .from(productVariants)
          .where(and(eq(productVariants.tenantId, ctx.tenantId), eq(productVariants.sku, sku)));

        let variant = existingVariant;
        let productId = existingVariant?.productId;
        if (!productId) {
          const slug = this.slugify(name);
          const [createdProduct] = await tx
            .insert(products)
            .values({
              tenantId: ctx.tenantId,
              name,
              slug: `${slug}-${externalId
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '')}`.slice(0, 200),
              brand: values.brand || null,
              barcode: values.barcode || null,
              baseUnit: values.base_unit || 'piece',
              isActive: true,
            })
            .returning();
          if (!createdProduct) throw new Error('Failed to create POS product.');
          productId = createdProduct.id;
          const [createdVariant] = await tx
            .insert(productVariants)
            .values({
              tenantId: ctx.tenantId,
              productId: productId!,
              sku,
              variantName: values.variant_name || name,
              unitValue: values.unit_value || '1',
              unitLabel: values.unit_label || values.base_unit || 'piece',
              barcode: values.barcode || null,
              isActive: true,
            })
            .returning();
          if (!createdVariant) throw new Error('Failed to create POS product variant.');
          variant = createdVariant;
        } else {
          if (!existingVariant) throw new Error('Failed to resolve POS product variant.');
          await tx
            .update(products)
            .set({
              name,
              brand: values.brand || null,
              barcode: values.barcode || null,
              baseUnit: values.base_unit || 'piece',
              updatedAt: new Date(),
            })
            .where(and(eq(products.id, productId), eq(products.tenantId, ctx.tenantId)));
          await tx
            .update(productVariants)
            .set({
              variantName: values.variant_name || name,
              unitValue: values.unit_value || '1',
              unitLabel: values.unit_label || values.base_unit || 'piece',
              barcode: values.barcode || null,
              isActive: true,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(productVariants.id, existingVariant.id),
                eq(productVariants.tenantId, ctx.tenantId),
              ),
            );
        }

        if (!variant) throw new Error('Failed to resolve POS product variant.');
        const [existingBranchProduct] = await tx
          .select()
          .from(branchProducts)
          .where(
            and(
              eq(branchProducts.tenantId, ctx.tenantId),
              eq(branchProducts.branchId, branchId),
              eq(branchProducts.variantId, variant.id),
            ),
          );
        let branchProductId: string;
        if (existingBranchProduct) {
          await tx
            .update(branchProducts)
            .set({
              sellingPrice: price,
              compareAtPrice: values.compare_at_price || null,
              isAvailable: true,
              isSellable: true,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(branchProducts.id, existingBranchProduct.id),
                eq(branchProducts.tenantId, ctx.tenantId),
              ),
            );
          branchProductId = existingBranchProduct.id;
        } else {
          const [createdBranchProduct] = await tx
            .insert(branchProducts)
            .values({
              tenantId: ctx.tenantId,
              branchId,
              productId,
              variantId: variant.id,
              sellingPrice: price,
              compareAtPrice: values.compare_at_price || null,
              isAvailable: true,
              isSellable: true,
            })
            .returning();
          if (!createdBranchProduct) throw new Error('Failed to create POS branch product.');
          branchProductId = createdBranchProduct.id;
        }

        await tx
          .insert(externalProductMappings)
          .values({
            tenantId: ctx.tenantId,
            posConnectionId: connectionId,
            branchProductId,
            externalProductId: externalId,
            externalSku: sku,
          })
          .onConflictDoUpdate({
            target: [
              externalProductMappings.posConnectionId,
              externalProductMappings.externalProductId,
            ],
            set: {
              branchProductId,
              externalSku: sku,
              updatedAt: new Date(),
            },
          });
        success += 1;
      }
    });
    return success;
  }

  private async applyStockRows(
    ctx: TenantContext,
    connectionId: string,
    branchId: string,
    rows: Array<Record<string, string>>,
  ): Promise<number> {
    let success = 0;
    await this.dbConn.db.transaction(async (tx) => {
      for (const values of rows) {
        const sku = values.sku ?? values.external_sku ?? '';
        const externalId = values.external_id ?? sku;
        const quantity = values.quantity!;
        let mapping: { branchProductId: string } | undefined;
        const [mapped] = await tx
          .select({ branchProductId: externalProductMappings.branchProductId })
          .from(externalProductMappings)
          .where(
            and(
              eq(externalProductMappings.tenantId, ctx.tenantId),
              eq(externalProductMappings.posConnectionId, connectionId),
              eq(externalProductMappings.externalProductId, externalId),
            ),
          );
        mapping = mapped;

        let branchProductId = mapping?.branchProductId;
        if (!branchProductId) {
          const [variant] = await tx
            .select({ id: productVariants.id })
            .from(productVariants)
            .where(and(eq(productVariants.tenantId, ctx.tenantId), eq(productVariants.sku, sku)));
          if (!variant) continue;
          const [branchProduct] = await tx
            .select({ id: branchProducts.id })
            .from(branchProducts)
            .where(
              and(
                eq(branchProducts.tenantId, ctx.tenantId),
                eq(branchProducts.branchId, branchId),
                eq(branchProducts.variantId, variant.id),
              ),
            );
          if (!branchProduct) continue;
          branchProductId = branchProduct.id;
        }

        const [balance] = await tx
          .select()
          .from(inventoryBalances)
          .where(
            and(
              eq(inventoryBalances.tenantId, ctx.tenantId),
              eq(inventoryBalances.branchId, branchId),
              eq(inventoryBalances.branchProductId, branchProductId!),
            ),
          );

        const current = balance ? toNumber(balance.onHandQty) : 0;
        const reserved = balance ? toNumber(balance.reservedQty) : 0;
        if (reserved > toNumber(quantity)) continue;
        const delta = toNumber(quantity) - current;

        if (balance) {
          const [updated] = await tx
            .update(inventoryBalances)
            .set({
              onHandQty: quantity,
              version: balance.version + 1,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(inventoryBalances.id, balance.id),
                eq(inventoryBalances.tenantId, ctx.tenantId),
              ),
            )
            .returning();
          if (!updated) throw new Error('Failed to update POS stock balance.');
        } else {
          const [created] = await tx
            .insert(inventoryBalances)
            .values({
              tenantId: ctx.tenantId,
              branchId,
              branchProductId: branchProductId!,
              onHandQty: quantity,
              reservedQty: '0.000',
            })
            .returning();
          if (!created) throw new Error('Failed to create POS stock balance.');
        }

        await tx.insert(inventoryTransactions).values({
          tenantId: ctx.tenantId,
          branchId,
          branchProductId: branchProductId!,
          transactionType: 'count',
          quantityDelta: formatDelta(delta),
          referenceType: 'pos_sync',
          referenceId: null,
          actorUserId: ctx.userId,
          idempotencyKey: `${connectionId}:${externalId}:${quantity}`,
          note: 'POS stock import reconciliation',
        });
        success += 1;
      }
    });
    return success;
  }

  private async assertBranchInTenant(tenantId: string, branchId: string) {
    const [branch] = await this.dbConn.db
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.id, branchId), eq(branches.tenantId, tenantId)));
    if (!branch) throw DomainError.notFound('Branch not found.');
  }

  private rowError(rowNumber: number, field: string, reason: string): PosImportRowError {
    return { rowNumber, field, reason };
  }

  private slugify(value: string): string {
    return (
      value
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'product'
    ).slice(0, 180);
  }

  private formatJob(job: Record<string, unknown>): Record<string, unknown> {
    const row = job as Record<string, unknown>;
    return {
      id: row.id,
      posConnectionId: row.posConnectionId,
      branchId: row.branchId,
      jobType: row.jobType,
      status: row.status,
      recordsTotal: row.recordsTotal,
      recordsSuccess: row.recordsSuccess,
      recordsFailed: row.recordsFailed,
      errorSummary: row.errorSummary,
      startedAt: row.startedAt,
      completedAt: row.completedAt,
      createdAt: row.createdAt,
    };
  }
}

function toNumber(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatDelta(delta: number): string {
  return delta.toFixed(3).replace(/\.?0+$/, '');
}

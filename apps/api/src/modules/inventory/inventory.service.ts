import { Inject, Injectable } from '@nestjs/common';
import type {
  AdjustInventoryRequest,
  CreateReservationRequest,
  InventoryQuery,
  InventoryTransactionsQuery,
  TransitionReservationRequest,
  UpdateInventoryThresholdRequest,
} from '@supershop/contracts';
import {
  and,
  branches,
  branchProducts,
  desc,
  eq,
  inventoryBalances,
  inventoryTransactions,
  products,
  productVariants,
  sql,
  stockReservations,
  type Database,
  type DatabaseConnection,
} from '@supershop/database';
import { DomainError } from '../../common/errors/domain-error';
import { AuditService } from '../audit/audit.module';
import { DATABASE_CONNECTION } from '../database/database.module';
import type { TenantContext } from '../tenancy/tenancy.types';
import {
  computeAvailableQty,
  fromMilliUnits,
  isLowStock,
  normalizeQuantityDecimal,
  toMilliUnits,
} from './inventory-math';

type DbExecutor = Database | Parameters<Parameters<Database['transaction']>[0]>[0];

type LockedBalanceRow = {
  id: string;
  tenant_id: string;
  branch_id: string;
  branch_product_id: string;
  on_hand_qty: string;
  reserved_qty: string;
  low_stock_threshold: string | null;
  version: number;
  created_at: Date;
  updated_at: Date;
};

type LockedReservationRow = {
  id: string;
  tenant_id: string;
  branch_id: string;
  branch_product_id: string;
  order_id: string | null;
  order_item_id: string | null;
  quantity: string;
  status: 'active' | 'released' | 'consumed' | 'expired';
  idempotency_key: string | null;
  expires_at: Date;
  created_at: Date;
  updated_at: Date;
};

@Injectable()
export class InventoryService {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection,
    private readonly auditService: AuditService,
  ) {}

  async listBalances(ctx: TenantContext, branchId: string, query: InventoryQuery) {
    await this.assertBranchInTenant(this.dbConn.db, ctx.tenantId, branchId);

    const conditions = [
      eq(inventoryBalances.tenantId, ctx.tenantId),
      eq(inventoryBalances.branchId, branchId),
    ];
    if (query.branchProductId) {
      conditions.push(eq(inventoryBalances.branchProductId, query.branchProductId));
    }

    const rows = await this.dbConn.db
      .select({
        id: inventoryBalances.id,
        branchId: inventoryBalances.branchId,
        branchProductId: inventoryBalances.branchProductId,
        productId: branchProducts.productId,
        variantId: branchProducts.variantId,
        productName: products.name,
        variantName: productVariants.variantName,
        sku: productVariants.sku,
        onHandQty: inventoryBalances.onHandQty,
        reservedQty: inventoryBalances.reservedQty,
        lowStockThreshold: inventoryBalances.lowStockThreshold,
        version: inventoryBalances.version,
        updatedAt: inventoryBalances.updatedAt,
      })
      .from(inventoryBalances)
      .innerJoin(
        branchProducts,
        and(
          eq(branchProducts.id, inventoryBalances.branchProductId),
          eq(branchProducts.tenantId, ctx.tenantId),
        ),
      )
      .innerJoin(
        products,
        and(eq(products.id, branchProducts.productId), eq(products.tenantId, ctx.tenantId)),
      )
      .leftJoin(
        productVariants,
        and(
          eq(productVariants.id, branchProducts.variantId),
          eq(productVariants.tenantId, ctx.tenantId),
        ),
      )
      .where(and(...conditions))
      .orderBy(desc(inventoryBalances.updatedAt))
      .limit(query.limit);

    const items = rows.map((row) => ({
      ...row,
      availableQty: computeAvailableQty(row.onHandQty, row.reservedQty),
      isLowStock: isLowStock(row.onHandQty, row.reservedQty, row.lowStockThreshold),
    }));

    return {
      branchId,
      items: query.lowStockOnly ? items.filter((item) => item.isLowStock) : items,
    };
  }

  async listTransactions(ctx: TenantContext, branchId: string, query: InventoryTransactionsQuery) {
    await this.assertBranchInTenant(this.dbConn.db, ctx.tenantId, branchId);

    const conditions = [
      eq(inventoryTransactions.tenantId, ctx.tenantId),
      eq(inventoryTransactions.branchId, branchId),
    ];
    if (query.branchProductId) {
      conditions.push(eq(inventoryTransactions.branchProductId, query.branchProductId));
    }

    const items = await this.dbConn.db
      .select({
        id: inventoryTransactions.id,
        branchId: inventoryTransactions.branchId,
        branchProductId: inventoryTransactions.branchProductId,
        transactionType: inventoryTransactions.transactionType,
        quantityDelta: inventoryTransactions.quantityDelta,
        referenceType: inventoryTransactions.referenceType,
        referenceId: inventoryTransactions.referenceId,
        actorUserId: inventoryTransactions.actorUserId,
        idempotencyKey: inventoryTransactions.idempotencyKey,
        note: inventoryTransactions.note,
        createdAt: inventoryTransactions.createdAt,
      })
      .from(inventoryTransactions)
      .where(and(...conditions))
      .orderBy(desc(inventoryTransactions.createdAt))
      .limit(query.limit);

    return { branchId, items };
  }

  async updateThreshold(
    ctx: TenantContext,
    branchId: string,
    branchProductId: string,
    input: UpdateInventoryThresholdRequest,
    ipAddress?: string,
  ) {
    const normalizedThreshold =
      input.lowStockThreshold === null ? null : normalizeQuantityDecimal(input.lowStockThreshold);

    const result = await this.dbConn.db.transaction(async (tx) => {
      await this.assertBranchProductInBranch(tx, ctx.tenantId, branchId, branchProductId);
      await this.ensureBalanceRow(tx, ctx.tenantId, branchId, branchProductId);

      const locked = await this.lockBalanceRow(tx, ctx.tenantId, branchId, branchProductId);
      const [updated] = await tx
        .update(inventoryBalances)
        .set({
          lowStockThreshold: normalizedThreshold,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(inventoryBalances.id, locked.id),
            eq(inventoryBalances.tenantId, ctx.tenantId),
            eq(inventoryBalances.branchId, branchId),
          ),
        )
        .returning();

      if (!updated) {
        throw new Error('Failed to update inventory threshold.');
      }

      return { before: locked.low_stock_threshold, updated };
    });

    await this.auditService.record({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: 'inventory.threshold.updated',
      entityType: 'inventory_balance',
      entityId: result.updated.id,
      beforeData: { lowStockThreshold: result.before },
      afterData: { lowStockThreshold: result.updated.lowStockThreshold },
      ipAddress,
    });

    return this.formatBalance(result.updated);
  }

  async adjustStock(
    ctx: TenantContext,
    branchId: string,
    input: AdjustInventoryRequest,
    ipAddress?: string,
  ) {
    const deltaMilli = toMilliUnits(input.quantityDelta);
    const normalizedDelta = fromMilliUnits(deltaMilli);

    const result = await this.dbConn.db
      .transaction((tx) =>
        this.adjustStockInTx(tx, {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          branchId,
          input,
        }),
      )
      .catch(async (error: unknown) => {
        if (!this.isUniqueViolation(error)) {
          throw error;
        }
        return this.replayExistingAdjustment(this.dbConn.db, ctx.tenantId, branchId, input);
      });

    if (!result.idempotentReplay) {
      await this.auditService.record({
        tenantId: ctx.tenantId,
        actorUserId: ctx.userId,
        action: `inventory.${input.transactionType}`,
        entityType: 'inventory_balance',
        entityId: result.balance.id,
        afterData: {
          branchProductId: input.branchProductId,
          quantityDelta: normalizedDelta,
          onHandQty: result.balance.onHandQty,
          reservedQty: result.balance.reservedQty,
          transactionId: result.transaction.id,
        },
        ipAddress,
      });
    }

    return {
      balance: this.formatBalance(result.balance),
      transaction: result.transaction,
      idempotentReplay: result.idempotentReplay,
    };
  }

  async adjustStockInTx(
    tx: DbExecutor,
    params: {
      tenantId: string;
      actorUserId: string | null;
      branchId: string;
      input: AdjustInventoryRequest;
    },
  ) {
    const { tenantId, actorUserId, branchId, input } = params;
    const deltaMilli = toMilliUnits(input.quantityDelta);
    const normalizedDelta = fromMilliUnits(deltaMilli);

    await this.assertBranchProductInBranch(tx, tenantId, branchId, input.branchProductId);

    const existing = await this.findExistingAdjustment(tx, tenantId, input.idempotencyKey);
    if (existing) {
      return this.validateAdjustmentReplay(tx, tenantId, branchId, input, existing);
    }

    try {
      return await tx.transaction(async (savepoint) => {
        await this.ensureBalanceRow(savepoint, tenantId, branchId, input.branchProductId);
        const locked = await this.lockBalanceRow(
          savepoint,
          tenantId,
          branchId,
          input.branchProductId,
        );

        const onHandMilli = toMilliUnits(locked.on_hand_qty);
        const reservedMilli = toMilliUnits(locked.reserved_qty);
        const nextOnHandMilli = onHandMilli + deltaMilli;

        if (nextOnHandMilli < 0n) {
          throw DomainError.conflict(
            `Stock adjustment would result in negative on-hand quantity (onHand=${fromMilliUnits(onHandMilli)}, delta=${normalizedDelta}).`,
          );
        }
        if (nextOnHandMilli < reservedMilli) {
          throw DomainError.conflict(
            `Stock adjustment would reduce on-hand quantity below reserved quantity (onHand=${fromMilliUnits(onHandMilli)}, reserved=${fromMilliUnits(reservedMilli)}, delta=${normalizedDelta}).`,
          );
        }

        const [updatedBalance] = await savepoint
          .update(inventoryBalances)
          .set({
            onHandQty: fromMilliUnits(nextOnHandMilli),
            version: locked.version + 1,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(inventoryBalances.id, locked.id),
              eq(inventoryBalances.tenantId, tenantId),
              eq(inventoryBalances.branchId, branchId),
            ),
          )
          .returning();

        const [txRow] = await savepoint
          .insert(inventoryTransactions)
          .values({
            tenantId,
            branchId,
            branchProductId: input.branchProductId,
            transactionType: input.transactionType,
            quantityDelta: normalizedDelta,
            referenceType: input.referenceType ?? null,
            referenceId: input.referenceId ?? null,
            actorUserId,
            idempotencyKey: input.idempotencyKey,
            note: input.note ?? null,
          })
          .returning();

        if (!updatedBalance || !txRow) {
          throw new Error('Failed to persist inventory adjustment.');
        }

        return { balance: updatedBalance, transaction: txRow, idempotentReplay: false as const };
      });
    } catch (error: unknown) {
      if (!this.isUniqueViolation(error)) {
        throw error;
      }
      return this.replayExistingAdjustment(tx, tenantId, branchId, input);
    }
  }

  async reserveStock(
    ctx: TenantContext,
    branchId: string,
    input: CreateReservationRequest,
    ipAddress?: string,
  ) {
    const result = await this.dbConn.db
      .transaction((tx) =>
        this.reserveStockInTx(tx, {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          branchId,
          input,
        }),
      )
      .catch(async (error: unknown) => {
        if (!this.isUniqueViolation(error)) {
          throw error;
        }
        return this.replayExistingReservation(this.dbConn.db, ctx.tenantId, branchId, input);
      });

    if (!result.idempotentReplay) {
      await this.auditService.record({
        tenantId: ctx.tenantId,
        actorUserId: ctx.userId,
        action: 'inventory.reservation.created',
        entityType: 'stock_reservation',
        entityId: result.reservation.id,
        afterData: {
          branchProductId: input.branchProductId,
          quantity: result.reservation.quantity,
          status: result.reservation.status,
          reservedQty: result.balance.reservedQty,
        },
        ipAddress,
      });
    }

    return {
      reservation: result.reservation,
      balance: this.formatBalance(result.balance),
      idempotentReplay: result.idempotentReplay,
    };
  }

  async reserveStockInTx(
    tx: DbExecutor,
    params: {
      tenantId: string;
      actorUserId: string | null;
      branchId: string;
      input: CreateReservationRequest;
    },
  ) {
    const { tenantId, actorUserId, branchId, input } = params;
    const qtyMilli = toMilliUnits(input.quantity);
    const normalizedQty = fromMilliUnits(qtyMilli);

    await this.assertBranchProductInBranch(tx, tenantId, branchId, input.branchProductId);

    const existing = await this.findExistingReservation(tx, tenantId, input.idempotencyKey);
    if (existing) {
      return this.validateReservationReplay(tx, tenantId, branchId, input, existing);
    }

    try {
      return await tx.transaction(async (savepoint) => {
        const locked = await this.lockBalanceRowOrNull(
          savepoint,
          tenantId,
          branchId,
          input.branchProductId,
        );
        if (!locked) {
          throw DomainError.insufficientStock('Insufficient available stock to reserve.', {
            availableQty: '0.000',
            requestedQty: normalizedQty,
          });
        }

        const onHandMilli = toMilliUnits(locked.on_hand_qty);
        const reservedMilli = toMilliUnits(locked.reserved_qty);
        const availableMilli = onHandMilli - reservedMilli;

        if (qtyMilli > availableMilli) {
          throw DomainError.insufficientStock('Insufficient available stock to reserve.', {
            availableQty: fromMilliUnits(availableMilli),
            requestedQty: normalizedQty,
          });
        }

        const [updatedBalance] = await savepoint
          .update(inventoryBalances)
          .set({
            reservedQty: fromMilliUnits(reservedMilli + qtyMilli),
            version: locked.version + 1,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(inventoryBalances.id, locked.id),
              eq(inventoryBalances.tenantId, tenantId),
              eq(inventoryBalances.branchId, branchId),
            ),
          )
          .returning();

        const expiresAt = new Date(Date.now() + input.ttlSeconds * 1000);
        const [reservation] = await savepoint
          .insert(stockReservations)
          .values({
            tenantId,
            branchId,
            branchProductId: input.branchProductId,
            orderId: input.orderId ?? null,
            orderItemId: input.orderItemId ?? null,
            quantity: normalizedQty,
            status: 'active',
            idempotencyKey: input.idempotencyKey,
            expiresAt,
          })
          .returning();

        if (!updatedBalance || !reservation) {
          throw new Error('Failed to persist stock reservation.');
        }

        await savepoint.insert(inventoryTransactions).values({
          tenantId,
          branchId,
          branchProductId: input.branchProductId,
          transactionType: 'reserve',
          quantityDelta: fromMilliUnits(-qtyMilli),
          referenceType: 'stock_reservation',
          referenceId: reservation.id,
          actorUserId,
          idempotencyKey: input.idempotencyKey,
          note: input.note ?? null,
        });

        return { reservation, balance: updatedBalance, idempotentReplay: false as const };
      });
    } catch (error: unknown) {
      if (!this.isUniqueViolation(error)) {
        throw error;
      }
      return this.replayExistingReservation(tx, tenantId, branchId, input);
    }
  }

  async releaseReservation(
    ctx: TenantContext,
    branchId: string,
    reservationId: string,
    input: TransitionReservationRequest,
    ipAddress?: string,
  ) {
    const result = await this.dbConn.db.transaction((tx) =>
      this.releaseReservationInTx(tx, {
        tenantId: ctx.tenantId,
        actorUserId: ctx.userId,
        branchId,
        reservationId,
        input,
      }),
    );

    if (!result.idempotentReplay) {
      await this.auditService.record({
        tenantId: ctx.tenantId,
        actorUserId: ctx.userId,
        action: 'inventory.reservation.released',
        entityType: 'stock_reservation',
        entityId: result.reservation.id,
        afterData: {
          branchProductId: result.reservation.branchProductId,
          quantity: result.reservation.quantity,
          status: result.reservation.status,
          reservedQty: result.balance.reservedQty,
        },
        ipAddress,
      });
    }

    return {
      reservation: result.reservation,
      balance: this.formatBalance(result.balance),
      idempotentReplay: result.idempotentReplay,
    };
  }

  async releaseReservationInTx(
    tx: DbExecutor,
    params: {
      tenantId: string;
      actorUserId: string | null;
      branchId: string;
      reservationId: string;
      input: TransitionReservationRequest;
    },
  ) {
    const { tenantId, actorUserId, branchId, reservationId, input } = params;
    const lockedRes = await this.lockReservationRow(tx, tenantId, branchId, reservationId);
    const ledgerKey = input.idempotencyKey ?? `release:${reservationId}`;

    if (lockedRes.status !== 'active') {
      if (lockedRes.status === 'released' && input.idempotencyKey) {
        const [existingLedger] = await tx
          .select({ id: inventoryTransactions.id })
          .from(inventoryTransactions)
          .where(
            and(
              eq(inventoryTransactions.tenantId, tenantId),
              eq(inventoryTransactions.referenceType, 'stock_reservation'),
              eq(inventoryTransactions.referenceId, reservationId),
              eq(inventoryTransactions.transactionType, 'release'),
              eq(inventoryTransactions.idempotencyKey, input.idempotencyKey),
            ),
          );
        if (existingLedger) {
          const [reservation] = await tx
            .select()
            .from(stockReservations)
            .where(
              and(
                eq(stockReservations.id, reservationId),
                eq(stockReservations.tenantId, tenantId),
              ),
            );
          const [balance] = await tx
            .select()
            .from(inventoryBalances)
            .where(
              and(
                eq(inventoryBalances.tenantId, tenantId),
                eq(inventoryBalances.branchId, branchId),
                eq(inventoryBalances.branchProductId, lockedRes.branch_product_id),
              ),
            );
          if (!reservation || !balance) {
            throw new Error('Missing reservation or balance for idempotent replay.');
          }
          return { reservation, balance, idempotentReplay: true as const };
        }
      }
      throw DomainError.conflict(
        `Reservation cannot be released from status "${lockedRes.status}".`,
      );
    }

    const lockedBalance = await this.lockBalanceRow(
      tx,
      tenantId,
      branchId,
      lockedRes.branch_product_id,
    );
    const qtyMilli = toMilliUnits(lockedRes.quantity);
    const reservedMilli = toMilliUnits(lockedBalance.reserved_qty);
    const nextReservedMilli = reservedMilli - qtyMilli;

    if (nextReservedMilli < 0n) {
      throw DomainError.conflict('Cannot release more stock than currently reserved.');
    }

    const [updatedBalance] = await tx
      .update(inventoryBalances)
      .set({
        reservedQty: fromMilliUnits(nextReservedMilli),
        version: lockedBalance.version + 1,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(inventoryBalances.id, lockedBalance.id),
          eq(inventoryBalances.tenantId, tenantId),
          eq(inventoryBalances.branchId, branchId),
        ),
      )
      .returning();

    const [updatedReservation] = await tx
      .update(stockReservations)
      .set({
        status: 'released',
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(stockReservations.id, lockedRes.id),
          eq(stockReservations.tenantId, tenantId),
          eq(stockReservations.branchId, branchId),
        ),
      )
      .returning();

    if (!updatedBalance || !updatedReservation) {
      throw new Error('Failed to persist reservation release.');
    }

    await tx.insert(inventoryTransactions).values({
      tenantId,
      branchId,
      branchProductId: lockedRes.branch_product_id,
      transactionType: 'release',
      quantityDelta: fromMilliUnits(qtyMilli),
      referenceType: 'stock_reservation',
      referenceId: updatedReservation.id,
      actorUserId,
      idempotencyKey: ledgerKey,
      note: input.note ?? null,
    });

    return {
      reservation: updatedReservation,
      balance: updatedBalance,
      idempotentReplay: false as const,
    };
  }

  async consumeReservation(
    ctx: TenantContext,
    branchId: string,
    reservationId: string,
    input: TransitionReservationRequest,
    ipAddress?: string,
  ) {
    const result = await this.dbConn.db.transaction((tx) =>
      this.consumeReservationInTx(tx, {
        tenantId: ctx.tenantId,
        actorUserId: ctx.userId,
        branchId,
        reservationId,
        input,
      }),
    );

    if (!result.idempotentReplay) {
      await this.auditService.record({
        tenantId: ctx.tenantId,
        actorUserId: ctx.userId,
        action: 'inventory.reservation.consumed',
        entityType: 'stock_reservation',
        entityId: result.reservation.id,
        afterData: {
          branchProductId: result.reservation.branchProductId,
          quantity: result.reservation.quantity,
          status: result.reservation.status,
          onHandQty: result.balance.onHandQty,
          reservedQty: result.balance.reservedQty,
        },
        ipAddress,
      });
    }

    return {
      reservation: result.reservation,
      balance: this.formatBalance(result.balance),
      idempotentReplay: result.idempotentReplay,
    };
  }

  async consumeReservationInTx(
    tx: DbExecutor,
    params: {
      tenantId: string;
      actorUserId: string | null;
      branchId: string;
      reservationId: string;
      input: TransitionReservationRequest;
    },
  ) {
    const { tenantId, actorUserId, branchId, reservationId, input } = params;
    const lockedRes = await this.lockReservationRow(tx, tenantId, branchId, reservationId);
    const ledgerKey = input.idempotencyKey ?? `consume:${reservationId}`;

    if (lockedRes.status !== 'active') {
      if (lockedRes.status === 'consumed' && input.idempotencyKey) {
        const [existingLedger] = await tx
          .select({ id: inventoryTransactions.id })
          .from(inventoryTransactions)
          .where(
            and(
              eq(inventoryTransactions.tenantId, tenantId),
              eq(inventoryTransactions.referenceType, 'stock_reservation'),
              eq(inventoryTransactions.referenceId, reservationId),
              eq(inventoryTransactions.transactionType, 'consume'),
              eq(inventoryTransactions.idempotencyKey, input.idempotencyKey),
            ),
          );
        if (existingLedger) {
          const [reservation] = await tx
            .select()
            .from(stockReservations)
            .where(
              and(
                eq(stockReservations.id, reservationId),
                eq(stockReservations.tenantId, tenantId),
              ),
            );
          const [balance] = await tx
            .select()
            .from(inventoryBalances)
            .where(
              and(
                eq(inventoryBalances.tenantId, tenantId),
                eq(inventoryBalances.branchId, branchId),
                eq(inventoryBalances.branchProductId, lockedRes.branch_product_id),
              ),
            );
          if (!reservation || !balance) {
            throw new Error('Missing reservation or balance for idempotent replay.');
          }
          return { reservation, balance, idempotentReplay: true as const };
        }
      }
      throw DomainError.conflict(
        `Reservation cannot be consumed from status "${lockedRes.status}".`,
      );
    }

    const lockedBalance = await this.lockBalanceRow(
      tx,
      tenantId,
      branchId,
      lockedRes.branch_product_id,
    );
    const qtyMilli = toMilliUnits(lockedRes.quantity);
    const onHandMilli = toMilliUnits(lockedBalance.on_hand_qty);
    const reservedMilli = toMilliUnits(lockedBalance.reserved_qty);

    const nextOnHandMilli = onHandMilli - qtyMilli;
    const nextReservedMilli = reservedMilli - qtyMilli;

    if (nextOnHandMilli < 0n || nextReservedMilli < 0n) {
      throw DomainError.conflict('Cannot consume reservation beyond current stock balance.');
    }

    const [updatedBalance] = await tx
      .update(inventoryBalances)
      .set({
        onHandQty: fromMilliUnits(nextOnHandMilli),
        reservedQty: fromMilliUnits(nextReservedMilli),
        version: lockedBalance.version + 1,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(inventoryBalances.id, lockedBalance.id),
          eq(inventoryBalances.tenantId, tenantId),
          eq(inventoryBalances.branchId, branchId),
        ),
      )
      .returning();

    const [updatedReservation] = await tx
      .update(stockReservations)
      .set({
        status: 'consumed',
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(stockReservations.id, lockedRes.id),
          eq(stockReservations.tenantId, tenantId),
          eq(stockReservations.branchId, branchId),
        ),
      )
      .returning();

    if (!updatedBalance || !updatedReservation) {
      throw new Error('Failed to persist reservation consume.');
    }

    await tx.insert(inventoryTransactions).values({
      tenantId,
      branchId,
      branchProductId: lockedRes.branch_product_id,
      transactionType: 'consume',
      quantityDelta: fromMilliUnits(-qtyMilli),
      referenceType: 'stock_reservation',
      referenceId: updatedReservation.id,
      actorUserId,
      idempotencyKey: ledgerKey,
      note: input.note ?? null,
    });

    return {
      reservation: updatedReservation,
      balance: updatedBalance,
      idempotentReplay: false as const,
    };
  }

  /**
   * Atomically expires up to `limit` active reservations whose `expires_at <= now()`.
   * Uses `FOR UPDATE SKIP LOCKED` so multiple concurrent workers never double-release the same row.
   */
  async expireReservationsBatch(
    limit = 50,
    options?: { tenantId?: string },
  ): Promise<{
    expiredCount: number;
    expiredReservationIds: string[];
  }> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
      throw DomainError.badRequest('Expiration batch limit must be an integer between 1 and 500.');
    }

    const expiredReservationIds = await this.dbConn.db.transaction(async (tx) => {
      const tenantFilter = options?.tenantId ? sql`AND tenant_id = ${options.tenantId}` : sql``;
      const selected = await tx.execute<LockedReservationRow>(sql`
        SELECT id, tenant_id, branch_id, branch_product_id, order_id, order_item_id, quantity, status, idempotency_key, expires_at, created_at, updated_at
        FROM stock_reservations
        WHERE status = 'active'
          AND expires_at <= now()
          ${tenantFilter}
        ORDER BY expires_at ASC
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      `);

      // Sort by balance key to minimize lock-ordering deadlocks across concurrent workers.
      const rows = [...selected.rows].sort((a, b) => {
        const keyA = `${a.tenant_id}:${a.branch_id}:${a.branch_product_id}`;
        const keyB = `${b.tenant_id}:${b.branch_id}:${b.branch_product_id}`;
        return keyA.localeCompare(keyB);
      });

      const processedIds: string[] = [];

      for (const resRow of rows) {
        const lockedBalance = await this.lockBalanceRow(
          tx,
          resRow.tenant_id,
          resRow.branch_id,
          resRow.branch_product_id,
        );

        const qtyMilli = toMilliUnits(resRow.quantity);
        const reservedMilli = toMilliUnits(lockedBalance.reserved_qty);
        const nextReservedMilli = reservedMilli - qtyMilli;

        if (nextReservedMilli < 0n) {
          throw DomainError.conflict(
            `Cannot expire reservation ${resRow.id}: reserved quantity would become negative.`,
          );
        }

        await tx
          .update(inventoryBalances)
          .set({
            reservedQty: fromMilliUnits(nextReservedMilli),
            version: lockedBalance.version + 1,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(inventoryBalances.id, lockedBalance.id),
              eq(inventoryBalances.tenantId, resRow.tenant_id),
              eq(inventoryBalances.branchId, resRow.branch_id),
            ),
          );

        await tx
          .update(stockReservations)
          .set({
            status: 'expired',
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(stockReservations.id, resRow.id),
              eq(stockReservations.tenantId, resRow.tenant_id),
              eq(stockReservations.branchId, resRow.branch_id),
              eq(stockReservations.status, 'active'),
            ),
          );

        await tx.insert(inventoryTransactions).values({
          tenantId: resRow.tenant_id,
          branchId: resRow.branch_id,
          branchProductId: resRow.branch_product_id,
          transactionType: 'release',
          quantityDelta: fromMilliUnits(qtyMilli),
          referenceType: 'stock_reservation',
          referenceId: resRow.id,
          actorUserId: null,
          idempotencyKey: `expire:${resRow.id}`,
          note: 'Reservation expired',
        });

        processedIds.push(resRow.id);
      }

      return processedIds;
    });

    return {
      expiredCount: expiredReservationIds.length,
      expiredReservationIds,
    };
  }

  private isUniqueViolation(error: unknown): boolean {
    if (!error || typeof error !== 'object') {
      return false;
    }
    const candidate = error as { code?: unknown; cause?: unknown };
    if (candidate.code === '23505') {
      return true;
    }
    if (candidate.cause && typeof candidate.cause === 'object') {
      return (candidate.cause as { code?: unknown }).code === '23505';
    }
    return false;
  }

  private async findExistingAdjustment(tx: DbExecutor, tenantId: string, idempotencyKey: string) {
    const [existing] = await tx
      .select()
      .from(inventoryTransactions)
      .where(
        and(
          eq(inventoryTransactions.tenantId, tenantId),
          eq(inventoryTransactions.idempotencyKey, idempotencyKey),
        ),
      );
    return existing ?? null;
  }

  private async validateAdjustmentReplay(
    tx: DbExecutor,
    tenantId: string,
    branchId: string,
    input: AdjustInventoryRequest,
    existingTx: typeof inventoryTransactions.$inferSelect,
  ) {
    const deltaMilli = toMilliUnits(input.quantityDelta);
    if (
      existingTx.branchId !== branchId ||
      existingTx.branchProductId !== input.branchProductId ||
      existingTx.transactionType !== input.transactionType ||
      toMilliUnits(existingTx.quantityDelta) !== deltaMilli
    ) {
      throw DomainError.conflict(
        'Idempotency key was already used with a different inventory adjustment payload.',
      );
    }
    const [balance] = await tx
      .select()
      .from(inventoryBalances)
      .where(
        and(
          eq(inventoryBalances.tenantId, tenantId),
          eq(inventoryBalances.branchId, branchId),
          eq(inventoryBalances.branchProductId, input.branchProductId),
        ),
      );
    if (!balance) {
      throw new Error('Inventory balance missing for existing transaction.');
    }
    return { balance, transaction: existingTx, idempotentReplay: true as const };
  }

  private async replayExistingAdjustment(
    tx: DbExecutor,
    tenantId: string,
    branchId: string,
    input: AdjustInventoryRequest,
  ) {
    const existing = await this.findExistingAdjustment(tx, tenantId, input.idempotencyKey);
    if (!existing) {
      throw DomainError.conflict('Concurrent idempotency conflict; please retry.');
    }
    return this.validateAdjustmentReplay(tx, tenantId, branchId, input, existing);
  }

  private async findExistingReservation(tx: DbExecutor, tenantId: string, idempotencyKey: string) {
    const [existing] = await tx
      .select()
      .from(stockReservations)
      .where(
        and(
          eq(stockReservations.tenantId, tenantId),
          eq(stockReservations.idempotencyKey, idempotencyKey),
        ),
      );
    return existing ?? null;
  }

  private async validateReservationReplay(
    tx: DbExecutor,
    tenantId: string,
    branchId: string,
    input: CreateReservationRequest,
    existing: typeof stockReservations.$inferSelect,
  ) {
    const qtyMilli = toMilliUnits(input.quantity);
    if (
      existing.branchId !== branchId ||
      existing.branchProductId !== input.branchProductId ||
      toMilliUnits(existing.quantity) !== qtyMilli
    ) {
      throw DomainError.conflict(
        'Idempotency key was already used with a different reservation payload.',
      );
    }
    const [balance] = await tx
      .select()
      .from(inventoryBalances)
      .where(
        and(
          eq(inventoryBalances.tenantId, tenantId),
          eq(inventoryBalances.branchId, branchId),
          eq(inventoryBalances.branchProductId, input.branchProductId),
        ),
      );
    if (!balance) {
      throw new Error('Inventory balance missing for existing reservation.');
    }
    return { reservation: existing, balance, idempotentReplay: true as const };
  }

  private async replayExistingReservation(
    tx: DbExecutor,
    tenantId: string,
    branchId: string,
    input: CreateReservationRequest,
  ) {
    const existing = await this.findExistingReservation(tx, tenantId, input.idempotencyKey);
    if (!existing) {
      throw DomainError.conflict('Concurrent idempotency conflict; please retry.');
    }
    return this.validateReservationReplay(tx, tenantId, branchId, input, existing);
  }

  private formatBalance(balance: typeof inventoryBalances.$inferSelect) {
    return {
      id: balance.id,
      branchId: balance.branchId,
      branchProductId: balance.branchProductId,
      onHandQty: balance.onHandQty,
      reservedQty: balance.reservedQty,
      availableQty: computeAvailableQty(balance.onHandQty, balance.reservedQty),
      lowStockThreshold: balance.lowStockThreshold,
      isLowStock: isLowStock(balance.onHandQty, balance.reservedQty, balance.lowStockThreshold),
      version: balance.version,
      updatedAt: balance.updatedAt,
    };
  }

  private async assertBranchInTenant(tx: DbExecutor, tenantId: string, branchId: string) {
    const [branch] = await tx
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.id, branchId), eq(branches.tenantId, tenantId)));
    if (!branch) {
      throw DomainError.notFound('Branch not found.');
    }
  }

  private async assertBranchProductInBranch(
    tx: DbExecutor,
    tenantId: string,
    branchId: string,
    branchProductId: string,
  ) {
    const [bp] = await tx
      .select({ id: branchProducts.id })
      .from(branchProducts)
      .where(
        and(
          eq(branchProducts.id, branchProductId),
          eq(branchProducts.tenantId, tenantId),
          eq(branchProducts.branchId, branchId),
        ),
      );
    if (!bp) {
      throw DomainError.notFound('Branch product not found in this branch.');
    }
  }

  private async ensureBalanceRow(
    tx: DbExecutor,
    tenantId: string,
    branchId: string,
    branchProductId: string,
  ) {
    await tx
      .insert(inventoryBalances)
      .values({
        tenantId,
        branchId,
        branchProductId,
        onHandQty: '0.000',
        reservedQty: '0.000',
      })
      .onConflictDoNothing({ target: inventoryBalances.branchProductId });
  }

  private async lockBalanceRowOrNull(
    tx: DbExecutor,
    tenantId: string,
    branchId: string,
    branchProductId: string,
  ): Promise<LockedBalanceRow | null> {
    const result = await tx.execute<LockedBalanceRow>(sql`
      SELECT id, tenant_id, branch_id, branch_product_id, on_hand_qty, reserved_qty, low_stock_threshold, version, created_at, updated_at
      FROM inventory_balances
      WHERE tenant_id = ${tenantId}
        AND branch_id = ${branchId}
        AND branch_product_id = ${branchProductId}
      FOR UPDATE
    `);
    return result.rows[0] ?? null;
  }

  private async lockBalanceRow(
    tx: DbExecutor,
    tenantId: string,
    branchId: string,
    branchProductId: string,
  ): Promise<LockedBalanceRow> {
    const row = await this.lockBalanceRowOrNull(tx, tenantId, branchId, branchProductId);
    if (!row) {
      throw DomainError.notFound('Inventory balance not found.');
    }
    return row;
  }

  private async lockReservationRow(
    tx: DbExecutor,
    tenantId: string,
    branchId: string,
    reservationId: string,
  ): Promise<LockedReservationRow> {
    const result = await tx.execute<LockedReservationRow>(sql`
      SELECT id, tenant_id, branch_id, branch_product_id, order_id, order_item_id, quantity, status, idempotency_key, expires_at, created_at, updated_at
      FROM stock_reservations
      WHERE id = ${reservationId}
        AND tenant_id = ${tenantId}
        AND branch_id = ${branchId}
      FOR UPDATE
    `);
    const row = result.rows[0];
    if (!row) {
      throw DomainError.notFound('Stock reservation not found.');
    }
    return row;
  }
}

import { Inject, Injectable } from '@nestjs/common';
import type {
  CatalogQuery,
  CreateCategoryRequest,
  CreateProductRequest,
  CreateVariantRequest,
  SignedUploadRequest,
  UpdateCategoryRequest,
  UpdateProductRequest,
  UpsertBranchProductRequest,
} from '@supershop/contracts';
import {
  and,
  asc,
  branches,
  branchProducts,
  categories,
  eq,
  inArray,
  isNull,
  productCategoryLinks,
  products,
  productVariants,
  tenants,
  type Database,
  type DatabaseConnection,
} from '@supershop/database';
import { DomainError } from '../../common/errors/domain-error';
import { AuditService } from '../audit/audit.module';
import { DATABASE_CONNECTION } from '../database/database.module';
import type { TenantContext } from '../tenancy/tenancy.types';
import { STORAGE_ADAPTER, type StorageAdapter } from './storage-adapter.interface';

@Injectable()
export class CatalogService {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection,
    private readonly auditService: AuditService,
    @Inject(STORAGE_ADAPTER) private readonly storageAdapter: StorageAdapter,
  ) {}

  // --- Public catalog reads ---

  async listPublicBranchCatalog(slug: string, branchId: string, query: CatalogQuery) {
    const store = await this.getActivePublicTenant(slug);
    const [branch] = await this.dbConn.db
      .select({ id: branches.id, name: branches.name, code: branches.code })
      .from(branches)
      .where(
        and(
          eq(branches.id, branchId),
          eq(branches.tenantId, store.id),
          eq(branches.isActive, true),
        ),
      );
    if (!branch) {
      throw DomainError.notFound('Branch not found.');
    }

    let allowedProductIds: string[] | undefined;
    if (query.category) {
      const [cat] = await this.dbConn.db
        .select({ id: categories.id })
        .from(categories)
        .where(
          and(
            eq(categories.tenantId, store.id),
            eq(categories.slug, query.category.toLowerCase()),
            eq(categories.isActive, true),
          ),
        );
      if (!cat) {
        return { branch, items: [] };
      }
      const links = await this.dbConn.db
        .select({ productId: productCategoryLinks.productId })
        .from(productCategoryLinks)
        .where(
          and(
            eq(productCategoryLinks.tenantId, store.id),
            eq(productCategoryLinks.categoryId, cat.id),
          ),
        );
      allowedProductIds = links.map((l) => l.productId);
      if (allowedProductIds.length === 0) {
        return { branch, items: [] };
      }
    }

    const conditions = [
      eq(branchProducts.tenantId, store.id),
      eq(branchProducts.branchId, branch.id),
      eq(branchProducts.isAvailable, true),
      eq(branchProducts.isSellable, true),
      eq(products.isActive, true),
    ];
    if (allowedProductIds) {
      conditions.push(inArray(products.id, allowedProductIds));
    }

    const rows = await this.dbConn.db
      .select({
        branchProductId: branchProducts.id,
        productId: products.id,
        variantId: branchProducts.variantId,
        name: products.name,
        slug: products.slug,
        description: products.description,
        brand: products.brand,
        baseUnit: products.baseUnit,
        imageUrl: products.imageUrl,
        variantName: productVariants.variantName,
        sku: productVariants.sku,
        unitValue: productVariants.unitValue,
        unitLabel: productVariants.unitLabel,
        variantActive: productVariants.isActive,
        sellingPrice: branchProducts.sellingPrice,
        compareAtPrice: branchProducts.compareAtPrice,
      })
      .from(branchProducts)
      .innerJoin(products, eq(branchProducts.productId, products.id))
      .leftJoin(productVariants, eq(branchProducts.variantId, productVariants.id))
      .where(and(...conditions))
      .orderBy(asc(products.name));

    const searchLower = query.search?.toLowerCase();
    const items = rows
      .filter((row) => row.variantId === null || row.variantActive !== false)
      .filter((row) => {
        if (!searchLower) return true;
        return (
          row.name.toLowerCase().includes(searchLower) ||
          (row.brand?.toLowerCase().includes(searchLower) ?? false) ||
          (row.variantName?.toLowerCase().includes(searchLower) ?? false)
        );
      })
      .slice(0, query.limit)
      .map((row) => ({
        branchProductId: row.branchProductId,
        productId: row.productId,
        variantId: row.variantId,
        name: row.name,
        slug: row.slug,
        description: row.description,
        brand: row.brand,
        baseUnit: row.baseUnit,
        imageUrl: row.imageUrl,
        variantName: row.variantName,
        sku: row.sku,
        unitValue: row.unitValue,
        unitLabel: row.unitLabel,
        sellingPrice: row.sellingPrice,
        compareAtPrice: row.compareAtPrice,
      }));

    return { branch, items };
  }

  async getPublicProductById(slug: string, productId: string) {
    const store = await this.getActivePublicTenant(slug);
    const [product] = await this.dbConn.db
      .select({
        id: products.id,
        name: products.name,
        slug: products.slug,
        description: products.description,
        brand: products.brand,
        baseUnit: products.baseUnit,
        imageUrl: products.imageUrl,
      })
      .from(products)
      .where(
        and(
          eq(products.id, productId),
          eq(products.tenantId, store.id),
          eq(products.isActive, true),
        ),
      );

    if (!product) {
      throw DomainError.notFound('Product not found.');
    }

    const variants = await this.dbConn.db
      .select({
        id: productVariants.id,
        sku: productVariants.sku,
        variantName: productVariants.variantName,
        unitValue: productVariants.unitValue,
        unitLabel: productVariants.unitLabel,
      })
      .from(productVariants)
      .where(
        and(
          eq(productVariants.tenantId, store.id),
          eq(productVariants.productId, product.id),
          eq(productVariants.isActive, true),
        ),
      )
      .orderBy(asc(productVariants.variantName));

    return { ...product, variants };
  }

  // --- Merchant categories ---

  async listCategories(ctx: TenantContext) {
    return this.dbConn.db
      .select()
      .from(categories)
      .where(eq(categories.tenantId, ctx.tenantId))
      .orderBy(asc(categories.sortOrder), asc(categories.name));
  }

  async createCategory(ctx: TenantContext, input: CreateCategoryRequest, ipAddress?: string) {
    return this.dbConn.db.transaction(async (tx) => {
      if (input.parentId) {
        const [parent] = await tx
          .select({ id: categories.id })
          .from(categories)
          .where(and(eq(categories.id, input.parentId), eq(categories.tenantId, ctx.tenantId)));
        if (!parent) {
          throw DomainError.badRequest('Parent category does not belong to this tenant.');
        }
      }

      const [created] = await tx
        .insert(categories)
        .values({
          tenantId: ctx.tenantId,
          parentId: input.parentId ?? null,
          name: input.name,
          slug: input.slug,
          sortOrder: String(input.sortOrder ?? 0),
          isActive: input.isActive ?? true,
        })
        .returning();
      if (!created) throw new Error('Failed to create category.');

      await this.auditService.record(
        {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          action: 'category.created',
          entityType: 'category',
          entityId: created.id,
          afterData: { name: created.name, slug: created.slug },
          ipAddress: ipAddress ?? null,
        },
        tx as unknown as Database,
      );

      return created;
    });
  }

  async updateCategory(
    ctx: TenantContext,
    categoryId: string,
    input: UpdateCategoryRequest,
    ipAddress?: string,
  ) {
    return this.dbConn.db.transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(categories)
        .where(and(eq(categories.id, categoryId), eq(categories.tenantId, ctx.tenantId)));
      if (!before) {
        throw DomainError.notFound('Category not found.');
      }

      if (input.parentId) {
        const [parent] = await tx
          .select({ id: categories.id })
          .from(categories)
          .where(and(eq(categories.id, input.parentId), eq(categories.tenantId, ctx.tenantId)));
        if (!parent) {
          throw DomainError.badRequest('Parent category does not belong to this tenant.');
        }
      }

      const [updated] = await tx
        .update(categories)
        .set({
          name: input.name ?? before.name,
          parentId: input.parentId !== undefined ? input.parentId : before.parentId,
          sortOrder: input.sortOrder !== undefined ? String(input.sortOrder) : before.sortOrder,
          isActive: input.isActive ?? before.isActive,
          updatedAt: new Date(),
        })
        .where(and(eq(categories.id, categoryId), eq(categories.tenantId, ctx.tenantId)))
        .returning();

      await this.auditService.record(
        {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          action: 'category.updated',
          entityType: 'category',
          entityId: categoryId,
          beforeData: { name: before.name, isActive: before.isActive },
          afterData: updated ? { name: updated.name, isActive: updated.isActive } : null,
          ipAddress: ipAddress ?? null,
        },
        tx as unknown as Database,
      );

      return updated;
    });
  }

  // --- Merchant products & variants ---

  async listProducts(ctx: TenantContext) {
    const productRows = await this.dbConn.db
      .select()
      .from(products)
      .where(eq(products.tenantId, ctx.tenantId))
      .orderBy(asc(products.name));

    if (productRows.length === 0) return [];
    const productIds = productRows.map((p) => p.id);

    const variants = await this.dbConn.db
      .select()
      .from(productVariants)
      .where(
        and(
          eq(productVariants.tenantId, ctx.tenantId),
          inArray(productVariants.productId, productIds),
        ),
      );

    const catLinks = await this.dbConn.db
      .select({
        productId: productCategoryLinks.productId,
        categoryId: productCategoryLinks.categoryId,
      })
      .from(productCategoryLinks)
      .where(
        and(
          eq(productCategoryLinks.tenantId, ctx.tenantId),
          inArray(productCategoryLinks.productId, productIds),
        ),
      );

    return productRows.map((product) => ({
      ...product,
      categoryIds: catLinks
        .filter((link) => link.productId === product.id)
        .map((link) => link.categoryId),
      variants: variants.filter((variant) => variant.productId === product.id),
    }));
  }

  async getProduct(ctx: TenantContext, productId: string) {
    const [product] = await this.dbConn.db
      .select()
      .from(products)
      .where(and(eq(products.id, productId), eq(products.tenantId, ctx.tenantId)));
    if (!product) {
      throw DomainError.notFound('Product not found.');
    }

    const variants = await this.dbConn.db
      .select()
      .from(productVariants)
      .where(
        and(eq(productVariants.tenantId, ctx.tenantId), eq(productVariants.productId, product.id)),
      );

    const catLinks = await this.dbConn.db
      .select({ categoryId: productCategoryLinks.categoryId })
      .from(productCategoryLinks)
      .where(
        and(
          eq(productCategoryLinks.tenantId, ctx.tenantId),
          eq(productCategoryLinks.productId, product.id),
        ),
      );

    return {
      ...product,
      categoryIds: catLinks.map((link) => link.categoryId),
      variants,
    };
  }

  async createProduct(ctx: TenantContext, input: CreateProductRequest, ipAddress?: string) {
    return this.dbConn.db.transaction(async (tx) => {
      const uniqueCatIds = [...new Set(input.categoryIds)];
      await this.assertCategoriesBelongToTenant(
        tx as unknown as Database,
        ctx.tenantId,
        uniqueCatIds,
      );

      const [created] = await tx
        .insert(products)
        .values({
          tenantId: ctx.tenantId,
          name: input.name,
          slug: input.slug,
          description: input.description ?? null,
          brand: input.brand ?? null,
          barcode: input.barcode ?? null,
          baseUnit: input.baseUnit,
          imageUrl: input.imageUrl ?? null,
          imageKey: input.imageKey ?? null,
          isActive: input.isActive ?? true,
        })
        .returning();
      if (!created) throw new Error('Failed to create product.');

      for (const categoryId of uniqueCatIds) {
        await tx.insert(productCategoryLinks).values({
          tenantId: ctx.tenantId,
          productId: created.id,
          categoryId,
        });
      }

      await this.auditService.record(
        {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          action: 'product.created',
          entityType: 'product',
          entityId: created.id,
          afterData: { name: created.name, slug: created.slug, isActive: created.isActive },
          ipAddress: ipAddress ?? null,
        },
        tx as unknown as Database,
      );

      return { ...created, categoryIds: uniqueCatIds, variants: [] };
    });
  }

  async updateProduct(
    ctx: TenantContext,
    productId: string,
    input: UpdateProductRequest,
    ipAddress?: string,
  ) {
    return this.dbConn.db.transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(products)
        .where(and(eq(products.id, productId), eq(products.tenantId, ctx.tenantId)));
      if (!before) {
        throw DomainError.notFound('Product not found.');
      }

      if (input.categoryIds !== undefined) {
        const uniqueCatIds = [...new Set(input.categoryIds)];
        await this.assertCategoriesBelongToTenant(
          tx as unknown as Database,
          ctx.tenantId,
          uniqueCatIds,
        );
        await tx
          .delete(productCategoryLinks)
          .where(
            and(
              eq(productCategoryLinks.tenantId, ctx.tenantId),
              eq(productCategoryLinks.productId, productId),
            ),
          );
        for (const categoryId of uniqueCatIds) {
          await tx.insert(productCategoryLinks).values({
            tenantId: ctx.tenantId,
            productId,
            categoryId,
          });
        }
      }

      const [updated] = await tx
        .update(products)
        .set({
          name: input.name ?? before.name,
          description: input.description !== undefined ? input.description : before.description,
          brand: input.brand !== undefined ? input.brand : before.brand,
          barcode: input.barcode !== undefined ? input.barcode : before.barcode,
          baseUnit: input.baseUnit ?? before.baseUnit,
          imageUrl: input.imageUrl !== undefined ? input.imageUrl : before.imageUrl,
          imageKey: input.imageKey !== undefined ? input.imageKey : before.imageKey,
          isActive: input.isActive ?? before.isActive,
          updatedAt: new Date(),
        })
        .where(and(eq(products.id, productId), eq(products.tenantId, ctx.tenantId)))
        .returning();

      await this.auditService.record(
        {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          action: 'product.updated',
          entityType: 'product',
          entityId: productId,
          beforeData: { name: before.name, isActive: before.isActive },
          afterData: updated ? { name: updated.name, isActive: updated.isActive } : null,
          ipAddress: ipAddress ?? null,
        },
        tx as unknown as Database,
      );

      return updated;
    });
  }

  async createVariant(
    ctx: TenantContext,
    productId: string,
    input: CreateVariantRequest,
    ipAddress?: string,
  ) {
    return this.dbConn.db.transaction(async (tx) => {
      const [product] = await tx
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.id, productId), eq(products.tenantId, ctx.tenantId)));
      if (!product) {
        throw DomainError.notFound('Product not found.');
      }

      const [created] = await tx
        .insert(productVariants)
        .values({
          tenantId: ctx.tenantId,
          productId,
          sku: input.sku,
          variantName: input.variantName,
          unitValue: input.unitValue,
          unitLabel: input.unitLabel,
          barcode: input.barcode ?? null,
          isActive: input.isActive ?? true,
        })
        .returning();
      if (!created) throw new Error('Failed to create product variant.');

      await this.auditService.record(
        {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          action: 'product_variant.created',
          entityType: 'product_variant',
          entityId: created.id,
          afterData: { productId, sku: created.sku, variantName: created.variantName },
          ipAddress: ipAddress ?? null,
        },
        tx as unknown as Database,
      );

      return created;
    });
  }

  // --- Merchant branch pricing & availability ---

  async listBranchProducts(ctx: TenantContext, branchId: string) {
    return this.dbConn.db
      .select({
        id: branchProducts.id,
        branchId: branchProducts.branchId,
        productId: branchProducts.productId,
        variantId: branchProducts.variantId,
        productName: products.name,
        variantName: productVariants.variantName,
        sku: productVariants.sku,
        sellingPrice: branchProducts.sellingPrice,
        compareAtPrice: branchProducts.compareAtPrice,
        isAvailable: branchProducts.isAvailable,
        isSellable: branchProducts.isSellable,
        updatedAt: branchProducts.updatedAt,
      })
      .from(branchProducts)
      .innerJoin(products, eq(branchProducts.productId, products.id))
      .leftJoin(productVariants, eq(branchProducts.variantId, productVariants.id))
      .where(and(eq(branchProducts.tenantId, ctx.tenantId), eq(branchProducts.branchId, branchId)))
      .orderBy(asc(products.name));
  }

  async upsertBranchProduct(
    ctx: TenantContext,
    branchId: string,
    input: UpsertBranchProductRequest,
    ipAddress?: string,
  ) {
    return this.dbConn.db.transaction(async (tx) => {
      const [product] = await tx
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.id, input.productId), eq(products.tenantId, ctx.tenantId)));
      if (!product) {
        throw DomainError.badRequest('Product does not belong to this tenant.');
      }

      const variantId = input.variantId ?? null;
      if (variantId) {
        const [variant] = await tx
          .select({ id: productVariants.id })
          .from(productVariants)
          .where(
            and(
              eq(productVariants.id, variantId),
              eq(productVariants.tenantId, ctx.tenantId),
              eq(productVariants.productId, input.productId),
            ),
          );
        if (!variant) {
          throw DomainError.badRequest('Variant does not belong to this product and tenant.');
        }
      }

      const matchConditions = [
        eq(branchProducts.tenantId, ctx.tenantId),
        eq(branchProducts.branchId, branchId),
        eq(branchProducts.productId, input.productId),
        variantId ? eq(branchProducts.variantId, variantId) : isNull(branchProducts.variantId),
      ];

      const [existing] = await tx
        .select()
        .from(branchProducts)
        .where(and(...matchConditions));

      let saved;
      if (existing) {
        [saved] = await tx
          .update(branchProducts)
          .set({
            sellingPrice: input.sellingPrice,
            compareAtPrice: input.compareAtPrice ?? null,
            isAvailable: input.isAvailable,
            isSellable: input.isSellable,
            updatedAt: new Date(),
          })
          .where(eq(branchProducts.id, existing.id))
          .returning();
      } else {
        [saved] = await tx
          .insert(branchProducts)
          .values({
            tenantId: ctx.tenantId,
            branchId,
            productId: input.productId,
            variantId,
            sellingPrice: input.sellingPrice,
            compareAtPrice: input.compareAtPrice ?? null,
            isAvailable: input.isAvailable,
            isSellable: input.isSellable,
          })
          .returning();
      }

      if (!saved) throw new Error('Failed to save branch product.');

      await this.auditService.record(
        {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          action: existing ? 'branch_product.updated' : 'branch_product.created',
          entityType: 'branch_product',
          entityId: saved.id,
          beforeData: existing
            ? { sellingPrice: existing.sellingPrice, isAvailable: existing.isAvailable }
            : null,
          afterData: {
            branchId,
            productId: saved.productId,
            variantId: saved.variantId,
            sellingPrice: saved.sellingPrice,
            isAvailable: saved.isAvailable,
            isSellable: saved.isSellable,
          },
          ipAddress: ipAddress ?? null,
        },
        tx as unknown as Database,
      );

      return saved;
    });
  }

  // --- Signed image upload ---

  createSignedUpload(ctx: TenantContext, input: SignedUploadRequest) {
    return this.storageAdapter.createSignedUploadUrl({
      tenantId: ctx.tenantId,
      ...input,
    });
  }

  // --- Helpers ---

  private async getActivePublicTenant(slug: string): Promise<{ id: string }> {
    const [store] = await this.dbConn.db
      .select({ id: tenants.id })
      .from(tenants)
      .where(and(eq(tenants.slug, slug), inArray(tenants.status, ['active', 'trial'])));
    if (!store) {
      throw DomainError.notFound('Store not found.');
    }
    return store;
  }

  private async assertCategoriesBelongToTenant(
    db: Database,
    tenantId: string,
    categoryIds: string[],
  ): Promise<void> {
    if (categoryIds.length === 0) return;
    const found = await db
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.tenantId, tenantId), inArray(categories.id, categoryIds)));
    if (found.length !== categoryIds.length) {
      throw DomainError.badRequest('One or more category IDs do not belong to this tenant.');
    }
  }
}

import { Inject, Injectable } from '@nestjs/common';
import {
  MAX_PRODUCT_IMAGES,
  type AddProductImageRequest,
  type CatalogQuery,
  type CreateCategoryRequest,
  type CreateProductRequest,
  type CreateVariantRequest,
  type SignedUploadRequest,
  type UpdateCategoryRequest,
  type UpdateProductRequest,
  type ReorderProductImagesRequest,
  type UpsertBranchProductRequest,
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
  productImages,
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

  async listPublicCategories(slug: string) {
    const store = await this.getActivePublicTenant(slug);
    const items = await this.dbConn.db
      .select({
        id: categories.id,
        name: categories.name,
        slug: categories.slug,
        parentId: categories.parentId,
        sortOrder: categories.sortOrder,
      })
      .from(categories)
      .where(and(eq(categories.tenantId, store.id), eq(categories.isActive, true)))
      .orderBy(asc(categories.sortOrder), asc(categories.name));

    return { items };
  }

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
      .innerJoin(
        products,
        and(eq(branchProducts.productId, products.id), eq(products.tenantId, store.id)),
      )
      .leftJoin(
        productVariants,
        and(
          eq(branchProducts.variantId, productVariants.id),
          eq(productVariants.tenantId, store.id),
        ),
      )
      .where(and(...conditions))
      .orderBy(asc(products.name));

    const searchLower = query.search?.toLowerCase();
    const filteredRows = rows
      .filter((row) => row.variantId === null || row.variantActive !== false)
      .filter((row) => {
        if (!searchLower) return true;
        return (
          row.name.toLowerCase().includes(searchLower) ||
          (row.brand?.toLowerCase().includes(searchLower) ?? false) ||
          (row.variantName?.toLowerCase().includes(searchLower) ?? false)
        );
      })
      .slice(0, query.limit);

    const productIds = [...new Set(filteredRows.map((row) => row.productId))];
    const [imageRows, categoryRows] =
      productIds.length === 0
        ? [[], []]
        : await Promise.all([
            this.dbConn.db
              .select({
                id: productImages.id,
                productId: productImages.productId,
                variantId: productImages.variantId,
                imageUrl: productImages.imageUrl,
                sortOrder: productImages.sortOrder,
              })
              .from(productImages)
              .where(
                and(
                  eq(productImages.tenantId, store.id),
                  inArray(productImages.productId, productIds),
                ),
              )
              .orderBy(asc(productImages.sortOrder), asc(productImages.createdAt)),
            this.dbConn.db
              .select({
                productId: productCategoryLinks.productId,
                slug: categories.slug,
                name: categories.name,
              })
              .from(productCategoryLinks)
              .innerJoin(
                categories,
                and(
                  eq(productCategoryLinks.categoryId, categories.id),
                  eq(categories.tenantId, store.id),
                  eq(categories.isActive, true),
                ),
              )
              .where(
                and(
                  eq(productCategoryLinks.tenantId, store.id),
                  inArray(productCategoryLinks.productId, productIds),
                ),
              )
              .orderBy(asc(categories.sortOrder), asc(categories.name)),
          ]);

    const imagesByProduct = new Map<string, typeof imageRows>();
    for (const img of imageRows) {
      const list = imagesByProduct.get(img.productId) ?? [];
      list.push(img);
      imagesByProduct.set(img.productId, list);
    }

    const categoriesByProduct = new Map<string, Array<{ slug: string; name: string }>>();
    for (const cat of categoryRows) {
      const list = categoriesByProduct.get(cat.productId) ?? [];
      list.push({ slug: cat.slug, name: cat.name });
      categoriesByProduct.set(cat.productId, list);
    }

    const items = filteredRows.map((row) => {
      const productCats = categoriesByProduct.get(row.productId) ?? [];
      const rowImages = (imagesByProduct.get(row.productId) ?? [])
        .filter((img) => img.variantId === null || img.variantId === row.variantId)
        .map((img) => ({
          id: img.id,
          variantId: img.variantId,
          imageUrl: img.imageUrl,
          sortOrder: img.sortOrder,
        }));

      return {
        branchProductId: row.branchProductId,
        productId: row.productId,
        variantId: row.variantId,
        name: row.name,
        slug: row.slug,
        description: row.description,
        brand: row.brand,
        baseUnit: row.baseUnit,
        imageUrl: rowImages[0]?.imageUrl ?? row.imageUrl,
        images: rowImages,
        category: productCats[0]?.name ?? null,
        categories: productCats,
        variantName: row.variantName,
        sku: row.sku,
        unitValue: row.unitValue,
        unitLabel: row.unitLabel,
        sellingPrice: row.sellingPrice,
        compareAtPrice: row.compareAtPrice,
      };
    });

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

    const images = await this.listImages(this.dbConn.db, store.id, product.id);
    return { ...product, variants, images };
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
      images: await this.listImages(this.dbConn.db, ctx.tenantId, product.id),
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

  // --- Product images ---

  async addProductImage(
    ctx: TenantContext,
    productId: string,
    input: AddProductImageRequest,
    ipAddress?: string,
  ) {
    this.assertOwnProductImageKey(ctx.tenantId, input.imageKey);

    return this.dbConn.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      await this.lockProduct(db, ctx.tenantId, productId);

      if (input.variantId) {
        const [variant] = await db
          .select({ id: productVariants.id })
          .from(productVariants)
          .where(
            and(
              eq(productVariants.id, input.variantId),
              eq(productVariants.tenantId, ctx.tenantId),
              eq(productVariants.productId, productId),
            ),
          );
        if (!variant) throw DomainError.badRequest('Variant does not belong to this product.');
      }

      const existing = await this.listImages(db, ctx.tenantId, productId);
      if (existing.length >= MAX_PRODUCT_IMAGES) {
        throw DomainError.badRequest(`A product can have at most ${MAX_PRODUCT_IMAGES} images.`);
      }

      const [duplicate] = await db
        .select({ id: productImages.id })
        .from(productImages)
        .where(
          and(eq(productImages.tenantId, ctx.tenantId), eq(productImages.imageKey, input.imageKey)),
        );
      if (duplicate) throw DomainError.badRequest('This image has already been added.');

      const [created] = await db
        .insert(productImages)
        .values({
          tenantId: ctx.tenantId,
          productId,
          variantId: input.variantId ?? null,
          imageKey: input.imageKey,
          imageUrl: this.storageAdapter.getPublicUrl(input.imageKey),
          sortOrder: (existing.at(-1)?.sortOrder ?? -1) + 1,
        })
        .returning();
      if (!created) throw new Error('Failed to add product image.');

      await this.syncPrimaryImage(db, ctx.tenantId, productId);
      await this.auditImageChange(ctx, productId, 'product.image_added', created.id, ipAddress, db);

      return this.listImages(db, ctx.tenantId, productId);
    });
  }

  async reorderProductImages(
    ctx: TenantContext,
    productId: string,
    input: ReorderProductImagesRequest,
    ipAddress?: string,
  ) {
    return this.dbConn.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      await this.lockProduct(db, ctx.tenantId, productId);

      const existing = await this.listImages(db, ctx.tenantId, productId);
      const requested = new Set(input.imageIds);
      if (
        requested.size !== input.imageIds.length ||
        requested.size !== existing.length ||
        !existing.every((image) => requested.has(image.id))
      ) {
        throw DomainError.badRequest(
          'imageIds must list every image of this product exactly once.',
        );
      }

      for (const [sortOrder, imageId] of input.imageIds.entries()) {
        await db
          .update(productImages)
          .set({ sortOrder })
          .where(and(eq(productImages.id, imageId), eq(productImages.tenantId, ctx.tenantId)));
      }

      await this.syncPrimaryImage(db, ctx.tenantId, productId);
      await this.auditImageChange(ctx, productId, 'product.images_reordered', null, ipAddress, db);

      return this.listImages(db, ctx.tenantId, productId);
    });
  }

  async deleteProductImage(
    ctx: TenantContext,
    productId: string,
    imageId: string,
    ipAddress?: string,
  ) {
    const result = await this.dbConn.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      await this.lockProduct(db, ctx.tenantId, productId);

      const [deleted] = await db
        .delete(productImages)
        .where(
          and(
            eq(productImages.id, imageId),
            eq(productImages.tenantId, ctx.tenantId),
            eq(productImages.productId, productId),
          ),
        )
        .returning({ id: productImages.id, imageKey: productImages.imageKey });
      if (!deleted) throw DomainError.notFound('Image not found.');

      await this.syncPrimaryImage(db, ctx.tenantId, productId);
      await this.auditImageChange(ctx, productId, 'product.image_deleted', imageId, ipAddress, db);

      return {
        deletedKey: deleted.imageKey,
        images: await this.listImages(db, ctx.tenantId, productId),
      };
    });

    if (result.deletedKey && this.storageAdapter.deleteObject) {
      await this.storageAdapter.deleteObject(result.deletedKey);
    }

    return result.images;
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

  private listImages(db: Database, tenantId: string, productId: string) {
    return db
      .select({
        id: productImages.id,
        variantId: productImages.variantId,
        imageUrl: productImages.imageUrl,
        sortOrder: productImages.sortOrder,
      })
      .from(productImages)
      .where(and(eq(productImages.tenantId, tenantId), eq(productImages.productId, productId)))
      .orderBy(asc(productImages.sortOrder), asc(productImages.createdAt));
  }

  /** Row lock so concurrent image changes cannot exceed the limit or collide on order. */
  private async lockProduct(db: Database, tenantId: string, productId: string): Promise<void> {
    const [product] = await db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.id, productId), eq(products.tenantId, tenantId)))
      .for('update');
    if (!product) throw DomainError.notFound('Product not found.');
  }

  /** products.image_url/image_key mirror the first image so existing readers keep working. */
  private async syncPrimaryImage(db: Database, tenantId: string, productId: string): Promise<void> {
    const [primary] = await db
      .select({ imageUrl: productImages.imageUrl, imageKey: productImages.imageKey })
      .from(productImages)
      .where(and(eq(productImages.tenantId, tenantId), eq(productImages.productId, productId)))
      .orderBy(asc(productImages.sortOrder), asc(productImages.createdAt))
      .limit(1);
    await db
      .update(products)
      .set({
        imageUrl: primary?.imageUrl ?? null,
        imageKey: primary?.imageKey ?? null,
        updatedAt: new Date(),
      })
      .where(and(eq(products.id, productId), eq(products.tenantId, tenantId)));
  }

  private assertOwnProductImageKey(tenantId: string, imageKey: string): void {
    const prefix = `tenants/${tenantId}/products/`;
    const fileName = imageKey.slice(prefix.length);
    if (!imageKey.startsWith(prefix) || !/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(fileName)) {
      throw DomainError.badRequest('Invalid image key.');
    }
  }

  private auditImageChange(
    ctx: TenantContext,
    productId: string,
    action: string,
    imageId: string | null,
    ipAddress: string | undefined,
    db: Database,
  ) {
    return this.auditService.record(
      {
        tenantId: ctx.tenantId,
        actorUserId: ctx.userId,
        action,
        entityType: 'product',
        entityId: productId,
        afterData: { imageId },
        ipAddress: ipAddress ?? null,
      },
      db,
    );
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

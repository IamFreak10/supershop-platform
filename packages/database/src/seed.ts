import { createHash, randomBytes, scryptSync } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { createDatabase, type Database } from './client';
import {
  PERMISSION_DESCRIPTIONS,
  PERMISSION_KEYS,
  ROLE_DEFINITIONS,
  SYSTEM_ROLE_KEYS,
  type SystemRoleKey,
} from './rbac';
import {
  branches,
  branchMembers,
  branchProducts,
  categories,
  inventoryBalances,
  inventoryTransactions,
  memberRoles,
  permissions,
  productCategoryLinks,
  productImages,
  products,
  productVariants,
  rolePermissions,
  roles,
  tenantMembers,
  tenants,
  users,
} from './schema';

function hashPasswordForSeed(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function deterministicUuid(seed: string): string {
  const hex = createHash('sha256').update(seed).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

export async function seedRbac(db: Database): Promise<Record<SystemRoleKey, string>> {
  const permissionIds = new Map<string, string>();
  for (const key of PERMISSION_KEYS) {
    await db
      .insert(permissions)
      .values({ key, description: PERMISSION_DESCRIPTIONS[key] })
      .onConflictDoNothing({ target: permissions.key });

    const [row] = await db
      .select({ id: permissions.id })
      .from(permissions)
      .where(eq(permissions.key, key));
    if (!row) {
      throw new Error(`Failed to resolve seeded permission: ${key}`);
    }
    permissionIds.set(key, row.id);
  }

  const roleIds = {} as Record<SystemRoleKey, string>;
  for (const roleKey of SYSTEM_ROLE_KEYS) {
    const def = ROLE_DEFINITIONS[roleKey];
    const [existing] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.key, roleKey), isNull(roles.tenantId)));

    let roleId = existing?.id;
    if (!roleId) {
      const [inserted] = await db
        .insert(roles)
        .values({
          tenantId: null,
          key: roleKey,
          name: def.name,
          isSystem: true,
        })
        .returning({ id: roles.id });
      if (!inserted) {
        throw new Error(`Failed to insert system role: ${roleKey}`);
      }
      roleId = inserted.id;
    }
    roleIds[roleKey] = roleId;

    for (const permissionKey of def.permissions) {
      const permissionId = permissionIds.get(permissionKey);
      if (!permissionId) continue;
      await db
        .insert(rolePermissions)
        .values({ roleId, permissionId })
        .onConflictDoNothing({ target: [rolePermissions.roleId, rolePermissions.permissionId] });
    }
  }

  return roleIds;
}

async function ensureUser(
  db: Database,
  email: string,
  displayName: string,
  phone: string,
  password: string,
): Promise<string> {
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (existing) return existing.id;

  const [created] = await db
    .insert(users)
    .values({
      email,
      phone,
      displayName,
      passwordHash: hashPasswordForSeed(password),
      authProvider: 'local',
      isActive: true,
    })
    .returning({ id: users.id });
  if (!created) {
    throw new Error(`Failed to create seed user: ${email}`);
  }
  return created.id;
}

async function ensureTenantMember(
  db: Database,
  tenantId: string,
  userId: string,
  roleId: string,
): Promise<string> {
  const [existing] = await db
    .select({ id: tenantMembers.id })
    .from(tenantMembers)
    .where(and(eq(tenantMembers.tenantId, tenantId), eq(tenantMembers.userId, userId)));

  let memberId = existing?.id;
  if (!memberId) {
    const [created] = await db
      .insert(tenantMembers)
      .values({ tenantId, userId, status: 'active' })
      .returning({ id: tenantMembers.id });
    if (!created) {
      throw new Error('Failed to create seed tenant member');
    }
    memberId = created.id;
  }

  await db
    .insert(memberRoles)
    .values({ tenantId, tenantMemberId: memberId, roleId })
    .onConflictDoNothing({ target: [memberRoles.tenantMemberId, memberRoles.roleId] });

  return memberId;
}

async function ensureBranch(
  db: Database,
  tenantId: string,
  code: string,
  name: string,
  address: string,
  phone: string,
): Promise<string> {
  const [existing] = await db
    .select({ id: branches.id })
    .from(branches)
    .where(and(eq(branches.tenantId, tenantId), eq(branches.code, code)));
  if (existing) return existing.id;

  const [created] = await db
    .insert(branches)
    .values({ tenantId, code, name, address, phone, isActive: true })
    .returning({ id: branches.id });
  if (!created) {
    throw new Error(`Failed to create seed branch: ${code}`);
  }
  return created.id;
}

async function ensureCategory(
  db: Database,
  tenantId: string,
  slug: string,
  name: string,
  sortOrder: string,
): Promise<string> {
  const [existing] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.tenantId, tenantId), eq(categories.slug, slug)));
  if (existing) return existing.id;

  const [created] = await db
    .insert(categories)
    .values({ tenantId, name, slug, sortOrder, isActive: true })
    .returning({ id: categories.id });
  if (!created) {
    throw new Error(`Failed to create seed category: ${slug}`);
  }
  return created.id;
}

async function ensureOpeningStock(
  db: Database,
  input: {
    tenantId: string;
    branchId: string;
    branchCode: string;
    branchProductId: string;
    sku: string;
    qty: string;
    lowStockThreshold: string;
    actorUserId: string;
  },
): Promise<void> {
  const [existingBalance] = await db
    .select({ id: inventoryBalances.id })
    .from(inventoryBalances)
    .where(eq(inventoryBalances.branchProductId, input.branchProductId));

  if (existingBalance) return;

  await db.insert(inventoryBalances).values({
    tenantId: input.tenantId,
    branchId: input.branchId,
    branchProductId: input.branchProductId,
    onHandQty: input.qty,
    reservedQty: '0.000',
    lowStockThreshold: input.lowStockThreshold,
    version: 1,
  });

  await db
    .insert(inventoryTransactions)
    .values({
      tenantId: input.tenantId,
      branchId: input.branchId,
      branchProductId: input.branchProductId,
      transactionType: 'opening',
      quantityDelta: input.qty,
      referenceType: 'seed',
      actorUserId: input.actorUserId,
      idempotencyKey: `seed:opening:${input.branchCode}:${input.sku}`,
      note: 'Initial demo opening balance',
    })
    .onConflictDoNothing({
      target: [inventoryTransactions.tenantId, inventoryTransactions.idempotencyKey],
      where: sql`${inventoryTransactions.idempotencyKey} is not null`,
    });
}

type SeedProductDef = {
  slug: string;
  name: string;
  description: string;
  brand: string;
  baseUnit: string;
  sku: string;
  variantName: string;
  unitValue: string;
  unitLabel: string;
  categorySlug: string;
  priceA1: string;
  compareAtA1: string | null;
  priceA2: string;
  compareAtA2: string | null;
  stockA1: string;
  stockA2: string;
  lowStockThreshold: string;
  assetFiles: string[];
};

const SEED_PRODUCTS: SeedProductDef[] = [
  {
    slug: 'red-gala-apples',
    name: 'Red Gala Apples',
    description: 'Crisp, naturally sweet apples selected daily for everyday snacking.',
    brand: 'SuperFresh',
    baseUnit: 'pack',
    sku: 'GB-APPLES-1KG',
    variantName: '1 kg',
    unitValue: '1.000',
    unitLabel: 'kg',
    categorySlug: 'fresh',
    priceA1: '320.00',
    compareAtA1: '380.00',
    priceA2: '330.00',
    compareAtA2: '380.00',
    stockA1: '36.000',
    stockA2: '24.000',
    lowStockThreshold: '10.000',
    assetFiles: ['apples.jpg', 'apples-2.jpg'],
  },
  {
    slug: 'whole-farm-milk',
    name: 'Whole Farm Milk',
    description: 'Chilled pasteurized whole milk bottled fresh from local dairy farms.',
    brand: 'DairyCo',
    baseUnit: 'bottle',
    sku: 'GB-MILK-1L',
    variantName: '1 litre',
    unitValue: '1.000',
    unitLabel: 'L',
    categorySlug: 'dairy-and-eggs',
    priceA1: '110.00',
    compareAtA1: null,
    priceA2: '115.00',
    compareAtA2: null,
    stockA1: '42.000',
    stockA2: '18.000',
    lowStockThreshold: '12.000',
    assetFiles: ['milk.jpg', 'milk-2.jpg'],
  },
  {
    slug: 'aromatic-basmati-rice',
    name: 'Aromatic Basmati Rice',
    description: 'Aged long-grain aromatic rice with fluffy texture for everyday meals.',
    brand: 'Harvest',
    baseUnit: 'pack',
    sku: 'GB-BASMATI-5KG',
    variantName: '5 kg bag',
    unitValue: '5.000',
    unitLabel: 'kg',
    categorySlug: 'pantry',
    priceA1: '760.00',
    compareAtA1: '820.00',
    priceA2: '775.00',
    compareAtA2: '820.00',
    stockA1: '28.000',
    stockA2: '22.000',
    lowStockThreshold: '8.000',
    assetFiles: ['rice.jpg', 'rice-2.jpg'],
  },
  {
    slug: 'brown-farm-eggs',
    name: 'Brown Farm Eggs',
    description: 'Fresh grade-A brown eggs packed in recyclable pulp cartons.',
    brand: 'GreenNest',
    baseUnit: 'pack',
    sku: 'GB-EGGS-6',
    variantName: '6 pcs',
    unitValue: '6.000',
    unitLabel: 'pcs',
    categorySlug: 'dairy-and-eggs',
    priceA1: '95.00',
    compareAtA1: '108.00',
    priceA2: '98.00',
    compareAtA2: '108.00',
    stockA1: '6.000', // Intentionally low-stock in BAR-01 to showcase alerts
    stockA2: '30.000',
    lowStockThreshold: '10.000',
    assetFiles: ['eggs.jpg', 'eggs-2.jpg'],
  },
  {
    slug: 'pure-cooking-oil',
    name: 'Pure Cooking Oil',
    description: 'Cold-filtered golden cooking oil bottled cleanly for daily kitchen use.',
    brand: 'PantryPure',
    baseUnit: 'bottle',
    sku: 'GB-OIL-1L',
    variantName: '1 litre',
    unitValue: '1.000',
    unitLabel: 'L',
    categorySlug: 'pantry',
    priceA1: '215.00',
    compareAtA1: null,
    priceA2: '220.00',
    compareAtA2: null,
    stockA1: '32.000',
    stockA2: '20.000',
    lowStockThreshold: '8.000',
    assetFiles: ['oil.jpg', 'oil-2.jpg'],
  },
  {
    slug: 'medium-roast-coffee',
    name: 'Medium Roast Coffee',
    description: 'Balanced whole-bean coffee roasted in small batches with cocoa notes.',
    brand: 'Bean House',
    baseUnit: 'pack',
    sku: 'GB-COFFEE-250G',
    variantName: '250 g',
    unitValue: '250.000',
    unitLabel: 'g',
    categorySlug: 'beverages',
    priceA1: '450.00',
    compareAtA1: '495.00',
    priceA2: '460.00',
    compareAtA2: '495.00',
    stockA1: '14.000',
    stockA2: '12.000',
    lowStockThreshold: '5.000',
    assetFiles: ['coffee.jpg', 'coffee-2.jpg'],
  },
];

function seedLocalMediaFile(
  tenantId: string,
  sourceAssetsDir: string,
  targetMediaRoot: string,
  sourceFileName: string,
  deterministicKeySeed: string,
): { imageKey: string; copied: boolean } {
  const fileName = `${deterministicUuid(deterministicKeySeed)}.jpg`;
  const imageKey = `tenants/${tenantId}/products/${fileName}`;
  const srcPath = resolve(sourceAssetsDir, sourceFileName);
  const dstDir = resolve(targetMediaRoot, 'tenants', tenantId, 'products');
  const dstPath = resolve(dstDir, fileName);

  if (existsSync(srcPath)) {
    mkdirSync(dstDir, { recursive: true });
    if (!existsSync(dstPath)) {
      copyFileSync(srcPath, dstPath);
    }
    return { imageKey, copied: true };
  }
  return { imageKey, copied: false };
}

export async function runSeed(): Promise<void> {
  const databaseUrl =
    process.env.DATABASE_URL ??
    'postgresql://supershop:supershop_dev_password@localhost:55432/supershop';
  const seedPassword = process.env.SEED_DEMO_PASSWORD ?? 'DemoPass123!';
  const apiPort = process.env.API_PORT ?? '3000';
  const mediaBaseUrl = (
    process.env.MEDIA_BASE_URL ?? `http://localhost:${apiPort}/api/v1/media`
  ).replace(/\/+$/, '');
  const repoRoot = resolve(__dirname, '../../..');
  const sourceAssetsDir = resolve(repoRoot, 'apps/storefront/public/products');
  const targetMediaRoot = process.env.MEDIA_LOCAL_DIR
    ? resolve(repoRoot, 'apps/api', process.env.MEDIA_LOCAL_DIR)
    : resolve(repoRoot, 'apps/api/.media-dev');

  const { pool, db } = createDatabase(databaseUrl);
  try {
    await db.transaction(async (tx) => {
      const tdb = tx as unknown as Database;
      const roleIds = await seedRbac(tdb);

      const [existingTenant] = await tx
        .select({ id: tenants.id })
        .from(tenants)
        .where(eq(tenants.slug, 'green-basket'));

      let tenantId = existingTenant?.id;
      if (!tenantId) {
        const [created] = await tx
          .insert(tenants)
          .values({
            name: 'Green Basket',
            slug: 'green-basket',
            status: 'active',
            primaryColor: '#0F6A56',
            secondaryColor: '#8A5300',
            timezone: 'Asia/Dhaka',
          })
          .returning({ id: tenants.id });
        if (!created) {
          throw new Error('Failed to create demo tenant');
        }
        tenantId = created.id;
      }

      const branchA1Id = await ensureBranch(
        tdb,
        tenantId,
        'BAR-01',
        'Barishal Sadar',
        'Sadar Road, Barishal',
        '+8801700000001',
      );
      const branchA2Id = await ensureBranch(
        tdb,
        tenantId,
        'BAR-02',
        'Rupatoli',
        'Rupatoli Bus Stand, Barishal',
        '+8801700000002',
      );

      const ownerUserId = await ensureUser(
        tdb,
        'owner@greenbasket.local',
        'Green Basket Owner',
        '+8801711111101',
        seedPassword,
      );
      const managerUserId = await ensureUser(
        tdb,
        'manager@greenbasket.local',
        'Barishal Sadar Manager',
        '+8801711111102',
        seedPassword,
      );
      const sellerUserId = await ensureUser(
        tdb,
        'seller@greenbasket.local',
        'Barishal Sadar Seller',
        '+8801711111103',
        seedPassword,
      );

      await ensureTenantMember(tdb, tenantId, ownerUserId, roleIds.owner);
      const managerMemberId = await ensureTenantMember(
        tdb,
        tenantId,
        managerUserId,
        roleIds.manager,
      );
      const sellerMemberId = await ensureTenantMember(tdb, tenantId, sellerUserId, roleIds.seller);

      await tx
        .insert(branchMembers)
        .values({
          tenantId,
          branchId: branchA1Id,
          tenantMemberId: managerMemberId,
          status: 'active',
        })
        .onConflictDoNothing({
          target: [branchMembers.branchId, branchMembers.tenantMemberId],
        });

      await tx
        .insert(branchMembers)
        .values({
          tenantId,
          branchId: branchA1Id,
          tenantMemberId: sellerMemberId,
          status: 'active',
        })
        .onConflictDoNothing({
          target: [branchMembers.branchId, branchMembers.tenantMemberId],
        });

      // Seed storefront categories (idempotent)
      const categoryIds = new Map<string, string>();
      for (const [slug, name, sortOrder] of [
        ['fresh', 'Fresh', '1'],
        ['dairy-and-eggs', 'Dairy & Eggs', '2'],
        ['pantry', 'Pantry', '3'],
        ['beverages', 'Beverages', '4'],
      ] as const) {
        categoryIds.set(slug, await ensureCategory(tdb, tenantId, slug, name, sortOrder));
      }

      for (const item of SEED_PRODUCTS) {
        const [existingProd] = await tx
          .select({ id: products.id })
          .from(products)
          .where(and(eq(products.tenantId, tenantId), eq(products.slug, item.slug)));
        let productId = existingProd?.id;
        if (!productId) {
          const [createdProd] = await tx
            .insert(products)
            .values({
              tenantId,
              slug: item.slug,
              name: item.name,
              description: item.description,
              brand: item.brand,
              baseUnit: item.baseUnit,
              isActive: true,
            })
            .returning({ id: products.id });
          productId = createdProd?.id;
        }
        if (!productId) continue;

        const categoryId = categoryIds.get(item.categorySlug);
        if (categoryId) {
          await tx
            .insert(productCategoryLinks)
            .values({ tenantId, productId, categoryId })
            .onConflictDoNothing();
        }

        const [existingVar] = await tx
          .select({ id: productVariants.id })
          .from(productVariants)
          .where(and(eq(productVariants.tenantId, tenantId), eq(productVariants.sku, item.sku)));
        let variantId = existingVar?.id;
        if (!variantId) {
          const [createdVar] = await tx
            .insert(productVariants)
            .values({
              tenantId,
              productId,
              sku: item.sku,
              variantName: item.variantName,
              unitValue: item.unitValue,
              unitLabel: item.unitLabel,
              isActive: true,
            })
            .returning({ id: productVariants.id });
          variantId = createdVar?.id;
        }
        if (!variantId) continue;

        // Seed multi-image records mirrored to local dev media storage (idempotent)
        let primaryImageUrl: string | null = null;
        let primaryImageKey: string | null = null;
        for (const [sortOrder, assetFile] of item.assetFiles.entries()) {
          const { imageKey, copied } = seedLocalMediaFile(
            tenantId,
            sourceAssetsDir,
            targetMediaRoot,
            assetFile,
            `green-basket:${item.slug}:${sortOrder}:${assetFile}`,
          );
          if (!copied) continue;
          const imageUrl = `${mediaBaseUrl}/${imageKey}`;
          if (sortOrder === 0) {
            primaryImageUrl = imageUrl;
            primaryImageKey = imageKey;
          }
          await tx
            .insert(productImages)
            .values({
              tenantId,
              productId,
              variantId: null,
              imageKey,
              imageUrl,
              sortOrder,
            })
            .onConflictDoNothing({
              target: [productImages.tenantId, productImages.imageKey],
            });
        }
        if (primaryImageUrl && primaryImageKey) {
          await tx
            .update(products)
            .set({ imageUrl: primaryImageUrl, imageKey: primaryImageKey, updatedAt: new Date() })
            .where(and(eq(products.id, productId), eq(products.tenantId, tenantId)));
        }

        for (const [branchId, branchCode, sellingPrice, compareAtPrice, qty] of [
          [branchA1Id, 'BAR-01', item.priceA1, item.compareAtA1, item.stockA1],
          [branchA2Id, 'BAR-02', item.priceA2, item.compareAtA2, item.stockA2],
        ] as const) {
          const [existingBp] = await tx
            .select({ id: branchProducts.id })
            .from(branchProducts)
            .where(
              and(
                eq(branchProducts.tenantId, tenantId),
                eq(branchProducts.branchId, branchId),
                eq(branchProducts.productId, productId),
                eq(branchProducts.variantId, variantId),
              ),
            );
          let branchProductId = existingBp?.id;
          if (!branchProductId) {
            const [insertedBp] = await tx
              .insert(branchProducts)
              .values({
                tenantId,
                branchId,
                productId,
                variantId,
                sellingPrice,
                compareAtPrice,
                isAvailable: true,
                isSellable: true,
              })
              .returning({ id: branchProducts.id });
            branchProductId = insertedBp?.id;
          }
          if (!branchProductId) continue;

          await ensureOpeningStock(tdb, {
            tenantId,
            branchId,
            branchCode,
            branchProductId,
            sku: item.sku,
            qty,
            lowStockThreshold: item.lowStockThreshold,
            actorUserId: ownerUserId,
          });
        }
      }
    });
    console.log(
      'Seed completed: system RBAC roles/permissions, demo tenant green-basket, 4 categories, 6 products with images, branch prices, and opening inventory ledger balances.',
    );
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  runSeed().catch((error: unknown) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  });
}

import { randomBytes, scryptSync } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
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
  memberRoles,
  permissions,
  productCategoryLinks,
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

export async function runSeed(): Promise<void> {
  const databaseUrl =
    process.env.DATABASE_URL ??
    'postgresql://supershop:supershop_dev_password@localhost:55432/supershop';
  const seedPassword = process.env.SEED_DEMO_PASSWORD ?? 'DemoPass123!';

  const { pool, db } = createDatabase(databaseUrl);
  try {
    await db.transaction(async (tx) => {
      const roleIds = await seedRbac(tx as unknown as Database);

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
            primaryColor: '#15803d',
            secondaryColor: '#f59e0b',
            timezone: 'Asia/Dhaka',
          })
          .returning({ id: tenants.id });
        if (!created) {
          throw new Error('Failed to create demo tenant');
        }
        tenantId = created.id;
      }

      const branchA1Id = await ensureBranch(
        tx as unknown as Database,
        tenantId,
        'BAR-01',
        'Barishal Sadar',
        'Sadar Road, Barishal',
        '+8801700000001',
      );
      const branchA2Id = await ensureBranch(
        tx as unknown as Database,
        tenantId,
        'BAR-02',
        'Rupatoli',
        'Rupatoli Bus Stand, Barishal',
        '+8801700000002',
      );

      const ownerUserId = await ensureUser(
        tx as unknown as Database,
        'owner@greenbasket.local',
        'Green Basket Owner',
        '+8801711111101',
        seedPassword,
      );
      const managerUserId = await ensureUser(
        tx as unknown as Database,
        'manager@greenbasket.local',
        'Barishal Sadar Manager',
        '+8801711111102',
        seedPassword,
      );
      const sellerUserId = await ensureUser(
        tx as unknown as Database,
        'seller@greenbasket.local',
        'Barishal Sadar Seller',
        '+8801711111103',
        seedPassword,
      );

      await ensureTenantMember(tx as unknown as Database, tenantId, ownerUserId, roleIds.owner);
      const managerMemberId = await ensureTenantMember(
        tx as unknown as Database,
        tenantId,
        managerUserId,
        roleIds.manager,
      );
      const sellerMemberId = await ensureTenantMember(
        tx as unknown as Database,
        tenantId,
        sellerUserId,
        roleIds.seller,
      );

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

      // Seed minimal catalog demo items (idempotent)
      const [existingCatRice] = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.tenantId, tenantId), eq(categories.slug, 'rice-and-grains')));
      let riceCatId = existingCatRice?.id;
      if (!riceCatId) {
        const [inserted] = await tx
          .insert(categories)
          .values({ tenantId, name: 'Rice & Grains', slug: 'rice-and-grains', sortOrder: '1' })
          .returning({ id: categories.id });
        riceCatId = inserted?.id;
      }

      const [existingCatEggs] = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.tenantId, tenantId), eq(categories.slug, 'dairy-and-eggs')));
      let eggsCatId = existingCatEggs?.id;
      if (!eggsCatId) {
        const [inserted] = await tx
          .insert(categories)
          .values({ tenantId, name: 'Dairy & Eggs', slug: 'dairy-and-eggs', sortOrder: '2' })
          .returning({ id: categories.id });
        eggsCatId = inserted?.id;
      }

      const seedProducts = [
        {
          slug: 'rice-5kg',
          name: 'Miniket Rice 5kg',
          baseUnit: 'pack',
          sku: 'GB-RICE-5KG',
          variantName: '5 kg bag',
          unitValue: '5.000',
          unitLabel: 'kg',
          categoryId: riceCatId,
          priceA1: '450.00',
          priceA2: '465.00',
        },
        {
          slug: 'eggs-12-pcs',
          name: 'Farm Eggs 12 pcs',
          baseUnit: 'pack',
          sku: 'GB-EGGS-12',
          variantName: '12 pieces',
          unitValue: '12.000',
          unitLabel: 'pcs',
          categoryId: eggsCatId,
          priceA1: '150.00',
          priceA2: '155.00',
        },
      ];

      for (const item of seedProducts) {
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
              baseUnit: item.baseUnit,
              isActive: true,
            })
            .returning({ id: products.id });
          productId = createdProd?.id;
        }
        if (!productId) continue;

        if (item.categoryId) {
          await tx
            .insert(productCategoryLinks)
            .values({ tenantId, productId, categoryId: item.categoryId })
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

        for (const [branchId, sellingPrice] of [
          [branchA1Id, item.priceA1],
          [branchA2Id, item.priceA2],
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
          if (!existingBp) {
            await tx.insert(branchProducts).values({
              tenantId,
              branchId,
              productId,
              variantId,
              sellingPrice,
              isAvailable: true,
              isSellable: true,
            });
          }
        }
      }
    });
    console.log('Seed completed: system RBAC roles/permissions and demo tenant green-basket.');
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

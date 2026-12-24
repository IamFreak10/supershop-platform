import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const tenantStatusEnum = pgEnum('tenant_status', ['trial', 'active', 'suspended', 'closed']);
export const tenantMemberStatusEnum = pgEnum('tenant_member_status', [
  'active',
  'invited',
  'suspended',
]);
export const branchMemberStatusEnum = pgEnum('branch_member_status', ['active', 'inactive']);

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    phone: varchar('phone', { length: 32 }),
    email: varchar('email', { length: 255 }),
    displayName: varchar('display_name', { length: 120 }).notNull(),
    passwordHash: text('password_hash'),
    authProvider: varchar('auth_provider', { length: 40 }).notNull().default('local'),
    authProviderSubject: varchar('auth_provider_subject', { length: 255 }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('users_email_unique')
      .on(table.email)
      .where(sql`${table.email} is not null`),
    uniqueIndex('users_phone_unique')
      .on(table.phone)
      .where(sql`${table.phone} is not null`),
  ],
);

export const authSessions = pgTable(
  'auth_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accessTokenHash: text('access_token_hash').notNull(),
    refreshTokenHash: text('refresh_token_hash').notNull(),
    accessExpiresAt: timestamp('access_expires_at', { withTimezone: true }).notNull(),
    refreshExpiresAt: timestamp('refresh_expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('auth_sessions_access_hash_unique').on(table.accessTokenHash),
    uniqueIndex('auth_sessions_refresh_hash_unique').on(table.refreshTokenHash),
    index('auth_sessions_user_id_idx').on(table.userId),
  ],
);

export const tenants = pgTable(
  'tenants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 120 }).notNull(),
    slug: varchar('slug', { length: 80 }).notNull(),
    status: tenantStatusEnum('status').notNull().default('trial'),
    logoUrl: text('logo_url'),
    primaryColor: varchar('primary_color', { length: 16 }).notNull().default('#15803d'),
    secondaryColor: varchar('secondary_color', { length: 16 }).notNull().default('#f59e0b'),
    timezone: varchar('timezone', { length: 64 }).notNull().default('Asia/Dhaka'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('tenants_slug_unique').on(table.slug)],
);

export const tenantMembers = pgTable(
  'tenant_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    status: tenantMemberStatusEnum('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('tenant_members_tenant_user_unique').on(table.tenantId, table.userId),
    unique('tenant_members_tenant_id_unique').on(table.tenantId, table.id),
    index('tenant_members_user_id_idx').on(table.userId),
  ],
);

export const roles = pgTable(
  'roles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
    key: varchar('key', { length: 64 }).notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    isSystem: boolean('is_system').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('roles_system_key_unique')
      .on(table.key)
      .where(sql`${table.tenantId} is null`),
    uniqueIndex('roles_tenant_key_unique')
      .on(table.tenantId, table.key)
      .where(sql`${table.tenantId} is not null`),
    index('roles_tenant_id_idx').on(table.tenantId),
  ],
);

export const permissions = pgTable(
  'permissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    key: varchar('key', { length: 80 }).notNull(),
    description: varchar('description', { length: 255 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('permissions_key_unique').on(table.key)],
);

export const rolePermissions = pgTable(
  'role_permissions',
  {
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    permissionId: uuid('permission_id')
      .notNull()
      .references(() => permissions.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.roleId, table.permissionId] }),
    index('role_permissions_permission_idx').on(table.permissionId),
  ],
);

export const memberRoles = pgTable(
  'member_roles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    tenantMemberId: uuid('tenant_member_id').notNull(),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'member_roles_tenant_member_fk',
      columns: [table.tenantId, table.tenantMemberId],
      foreignColumns: [tenantMembers.tenantId, tenantMembers.id],
    }).onDelete('cascade'),
    uniqueIndex('member_roles_member_role_unique').on(table.tenantMemberId, table.roleId),
    index('member_roles_tenant_id_idx').on(table.tenantId),
    index('member_roles_role_id_idx').on(table.roleId),
  ],
);

export const branches = pgTable(
  'branches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    name: varchar('name', { length: 120 }).notNull(),
    code: varchar('code', { length: 32 }).notNull(),
    address: text('address').notNull(),
    phone: varchar('phone', { length: 32 }),
    latitude: numeric('latitude', { precision: 10, scale: 7 }),
    longitude: numeric('longitude', { precision: 10, scale: 7 }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('branches_tenant_code_unique').on(table.tenantId, table.code),
    unique('branches_tenant_id_unique').on(table.tenantId, table.id),
    index('branches_tenant_active_idx').on(table.tenantId, table.isActive),
  ],
);

export const branchMembers = pgTable(
  'branch_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    branchId: uuid('branch_id').notNull(),
    tenantMemberId: uuid('tenant_member_id').notNull(),
    status: branchMemberStatusEnum('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'branch_members_tenant_branch_fk',
      columns: [table.tenantId, table.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'branch_members_tenant_member_fk',
      columns: [table.tenantId, table.tenantMemberId],
      foreignColumns: [tenantMembers.tenantId, tenantMembers.id],
    }).onDelete('cascade'),
    uniqueIndex('branch_members_branch_member_unique').on(table.branchId, table.tenantMemberId),
    index('branch_members_tenant_member_idx').on(table.tenantId, table.tenantMemberId),
  ],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'set null' }),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    action: varchar('action', { length: 80 }).notNull(),
    entityType: varchar('entity_type', { length: 64 }).notNull(),
    entityId: varchar('entity_id', { length: 80 }).notNull(),
    beforeData: jsonb('before_data'),
    afterData: jsonb('after_data'),
    ipAddress: varchar('ip_address', { length: 64 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('audit_logs_tenant_created_idx').on(table.tenantId, table.createdAt),
    index('audit_logs_actor_idx').on(table.actorUserId),
  ],
);

// --- Day 3: Catalog, variants, and branch-specific pricing/availability ---

export const categories = pgTable(
  'categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    parentId: uuid('parent_id'),
    name: varchar('name', { length: 120 }).notNull(),
    slug: varchar('slug', { length: 120 }).notNull(),
    sortOrder: numeric('sort_order', { precision: 10, scale: 0 }).notNull().default('0'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('categories_tenant_slug_unique').on(table.tenantId, table.slug),
    unique('categories_tenant_id_unique').on(table.tenantId, table.id),
    index('categories_tenant_active_idx').on(table.tenantId, table.isActive),
  ],
);

export const products = pgTable(
  'products',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    name: varchar('name', { length: 200 }).notNull(),
    slug: varchar('slug', { length: 200 }).notNull(),
    description: text('description'),
    brand: varchar('brand', { length: 120 }),
    barcode: varchar('barcode', { length: 80 }),
    baseUnit: varchar('base_unit', { length: 32 }).notNull(),
    imageUrl: text('image_url'),
    imageKey: text('image_key'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('products_tenant_slug_unique').on(table.tenantId, table.slug),
    uniqueIndex('products_tenant_barcode_unique')
      .on(table.tenantId, table.barcode)
      .where(sql`${table.barcode} is not null`),
    unique('products_tenant_id_unique').on(table.tenantId, table.id),
    index('products_tenant_active_idx').on(table.tenantId, table.isActive),
  ],
);

export const productVariants = pgTable(
  'product_variants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    productId: uuid('product_id').notNull(),
    sku: varchar('sku', { length: 80 }).notNull(),
    variantName: varchar('variant_name', { length: 120 }).notNull(),
    unitValue: numeric('unit_value', { precision: 12, scale: 3 }).notNull(),
    unitLabel: varchar('unit_label', { length: 32 }).notNull(),
    barcode: varchar('barcode', { length: 80 }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'product_variants_tenant_product_fk',
      columns: [table.tenantId, table.productId],
      foreignColumns: [products.tenantId, products.id],
    }).onDelete('cascade'),
    uniqueIndex('product_variants_tenant_sku_unique').on(table.tenantId, table.sku),
    unique('product_variants_tenant_id_unique').on(table.tenantId, table.id),
    index('product_variants_product_idx').on(table.tenantId, table.productId),
  ],
);

export const productCategoryLinks = pgTable(
  'product_category_links',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').notNull(),
    categoryId: uuid('category_id').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.productId, table.categoryId] }),
    foreignKey({
      name: 'product_category_links_tenant_product_fk',
      columns: [table.tenantId, table.productId],
      foreignColumns: [products.tenantId, products.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'product_category_links_tenant_category_fk',
      columns: [table.tenantId, table.categoryId],
      foreignColumns: [categories.tenantId, categories.id],
    }).onDelete('cascade'),
    index('product_category_links_category_idx').on(table.tenantId, table.categoryId),
  ],
);

export const branchProducts = pgTable(
  'branch_products',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    branchId: uuid('branch_id').notNull(),
    productId: uuid('product_id').notNull(),
    variantId: uuid('variant_id'),
    sellingPrice: numeric('selling_price', { precision: 12, scale: 2 }).notNull(),
    compareAtPrice: numeric('compare_at_price', { precision: 12, scale: 2 }),
    isAvailable: boolean('is_available').notNull().default(true),
    isSellable: boolean('is_sellable').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'branch_products_tenant_branch_fk',
      columns: [table.tenantId, table.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'branch_products_tenant_product_fk',
      columns: [table.tenantId, table.productId],
      foreignColumns: [products.tenantId, products.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'branch_products_tenant_variant_fk',
      columns: [table.tenantId, table.variantId],
      foreignColumns: [productVariants.tenantId, productVariants.id],
    }).onDelete('cascade'),
    uniqueIndex('branch_products_branch_product_base_unique')
      .on(table.branchId, table.productId)
      .where(sql`${table.variantId} is null`),
    uniqueIndex('branch_products_branch_product_variant_unique')
      .on(table.branchId, table.productId, table.variantId)
      .where(sql`${table.variantId} is not null`),
    unique('branch_products_tenant_id_unique').on(table.tenantId, table.id),
    index('branch_products_tenant_branch_avail_idx').on(
      table.tenantId,
      table.branchId,
      table.isAvailable,
    ),
  ],
);

// --- Day 4: Inventory ledger & atomic reservations ---

export const inventoryTransactionTypeEnum = pgEnum('inventory_transaction_type', [
  'opening',
  'receive',
  'adjustment',
  'reserve',
  'release',
  'consume',
  'return',
  'waste',
  'count',
]);

export const stockReservationStatusEnum = pgEnum('stock_reservation_status', [
  'active',
  'released',
  'consumed',
  'expired',
]);

export const inventoryBalances = pgTable(
  'inventory_balances',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    branchId: uuid('branch_id').notNull(),
    branchProductId: uuid('branch_product_id').notNull(),
    onHandQty: numeric('on_hand_qty', { precision: 12, scale: 3 }).notNull().default('0.000'),
    reservedQty: numeric('reserved_qty', { precision: 12, scale: 3 }).notNull().default('0.000'),
    lowStockThreshold: numeric('low_stock_threshold', { precision: 12, scale: 3 }),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'inventory_balances_tenant_branch_fk',
      columns: [table.tenantId, table.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'inventory_balances_tenant_branch_product_fk',
      columns: [table.tenantId, table.branchProductId],
      foreignColumns: [branchProducts.tenantId, branchProducts.id],
    }).onDelete('cascade'),
    unique('inventory_balances_branch_product_unique').on(table.branchProductId),
    unique('inventory_balances_tenant_id_unique').on(table.tenantId, table.id),
    index('inventory_balances_tenant_branch_bp_idx').on(
      table.tenantId,
      table.branchId,
      table.branchProductId,
    ),
    check('inventory_balances_on_hand_non_negative', sql`${table.onHandQty} >= 0`),
    check('inventory_balances_reserved_non_negative', sql`${table.reservedQty} >= 0`),
    check(
      'inventory_balances_reserved_lte_on_hand',
      sql`${table.reservedQty} <= ${table.onHandQty}`,
    ),
  ],
);

export const inventoryTransactions = pgTable(
  'inventory_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    branchId: uuid('branch_id').notNull(),
    branchProductId: uuid('branch_product_id').notNull(),
    transactionType: inventoryTransactionTypeEnum('transaction_type').notNull(),
    quantityDelta: numeric('quantity_delta', { precision: 12, scale: 3 }).notNull(),
    referenceType: varchar('reference_type', { length: 64 }),
    referenceId: uuid('reference_id'),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    idempotencyKey: varchar('idempotency_key', { length: 128 }),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'inventory_transactions_tenant_branch_fk',
      columns: [table.tenantId, table.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'inventory_transactions_tenant_branch_product_fk',
      columns: [table.tenantId, table.branchProductId],
      foreignColumns: [branchProducts.tenantId, branchProducts.id],
    }).onDelete('restrict'),
    uniqueIndex('inventory_transactions_tenant_idempotency_unique')
      .on(table.tenantId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} is not null`),
    index('inventory_transactions_tenant_branch_bp_idx').on(
      table.tenantId,
      table.branchId,
      table.branchProductId,
      table.createdAt,
    ),
  ],
);

export const stockReservations = pgTable(
  'stock_reservations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    branchId: uuid('branch_id').notNull(),
    branchProductId: uuid('branch_product_id').notNull(),
    orderId: uuid('order_id'),
    orderItemId: uuid('order_item_id'),
    quantity: numeric('quantity', { precision: 12, scale: 3 }).notNull(),
    status: stockReservationStatusEnum('status').notNull().default('active'),
    idempotencyKey: varchar('idempotency_key', { length: 128 }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'stock_reservations_tenant_branch_fk',
      columns: [table.tenantId, table.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'stock_reservations_tenant_branch_product_fk',
      columns: [table.tenantId, table.branchProductId],
      foreignColumns: [branchProducts.tenantId, branchProducts.id],
    }).onDelete('cascade'),
    uniqueIndex('stock_reservations_tenant_idempotency_unique')
      .on(table.tenantId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} is not null`),
    index('stock_reservations_active_idx')
      .on(table.tenantId, table.branchId, table.branchProductId)
      .where(sql`${table.status} = 'active'`),
    check('stock_reservations_quantity_positive', sql`${table.quantity} > 0`),
  ],
);

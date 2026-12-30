import { sql } from 'drizzle-orm';
import {
  bigint,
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

export const productImages = pgTable(
  'product_images',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    productId: uuid('product_id').notNull(),
    variantId: uuid('variant_id'),
    imageUrl: text('image_url').notNull(),
    // Null only for images migrated from a URL-only products.image_url.
    imageKey: text('image_key'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'product_images_tenant_product_fk',
      columns: [table.tenantId, table.productId],
      foreignColumns: [products.tenantId, products.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'product_images_tenant_variant_fk',
      columns: [table.tenantId, table.variantId],
      foreignColumns: [productVariants.tenantId, productVariants.id],
    }).onDelete('cascade'),
    uniqueIndex('product_images_tenant_key_unique').on(table.tenantId, table.imageKey),
    index('product_images_product_idx').on(table.tenantId, table.productId, table.sortOrder),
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

// --- Day 5: Cart, server quote, COD/pickup checkout & orders ---

export const cartStatusEnum = pgEnum('cart_status', ['active', 'converted', 'abandoned']);
export const fulfillmentMethodEnum = pgEnum('fulfillment_method', ['delivery', 'pickup']);
export const paymentMethodEnum = pgEnum('payment_method', [
  'cod',
  'pay_at_pickup',
  'sslcommerz_sandbox',
]);
export const orderStatusEnum = pgEnum('order_status', [
  'pending',
  'confirmed',
  'processing',
  'ready_for_pickup',
  'dispatched',
  'completed',
  'cancelled',
]);
export const paymentStatusEnum = pgEnum('payment_status', ['unpaid', 'paid', 'refunded']);

export const carts = pgTable(
  'carts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    branchId: uuid('branch_id').notNull(),
    status: cartStatusEnum('status').notNull().default('active'),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'carts_tenant_branch_fk',
      columns: [table.tenantId, table.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('restrict'),
    unique('carts_tenant_id_unique').on(table.tenantId, table.id),
    uniqueIndex('carts_active_tenant_customer_branch_unique')
      .on(table.tenantId, table.customerId, table.branchId)
      .where(sql`${table.status} = 'active'`),
    index('carts_tenant_customer_idx').on(table.tenantId, table.customerId),
    check('carts_version_positive', sql`${table.version} >= 1`),
  ],
);

export const cartItems = pgTable(
  'cart_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    cartId: uuid('cart_id').notNull(),
    branchId: uuid('branch_id').notNull(),
    branchProductId: uuid('branch_product_id').notNull(),
    quantity: numeric('quantity', { precision: 12, scale: 3 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'cart_items_tenant_cart_fk',
      columns: [table.tenantId, table.cartId],
      foreignColumns: [carts.tenantId, carts.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'cart_items_tenant_branch_fk',
      columns: [table.tenantId, table.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'cart_items_tenant_branch_product_fk',
      columns: [table.tenantId, table.branchProductId],
      foreignColumns: [branchProducts.tenantId, branchProducts.id],
    }).onDelete('restrict'),
    uniqueIndex('cart_items_cart_branch_product_unique').on(table.cartId, table.branchProductId),
    index('cart_items_tenant_cart_idx').on(table.tenantId, table.cartId),
    check('cart_items_quantity_positive', sql`${table.quantity} > 0`),
  ],
);

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    branchId: uuid('branch_id').notNull(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    cartId: uuid('cart_id').notNull(),
    orderNumber: varchar('order_number', { length: 40 }).notNull(),
    fulfillmentMethod: fulfillmentMethodEnum('fulfillment_method').notNull(),
    paymentMethod: paymentMethodEnum('payment_method').notNull(),
    status: orderStatusEnum('status').notNull().default('pending'),
    paymentStatus: paymentStatusEnum('payment_status').notNull().default('unpaid'),
    currency: varchar('currency', { length: 3 }).notNull().default('BDT'),
    subtotalMinor: bigint('subtotal_minor', { mode: 'number' }).notNull(),
    discountMinor: bigint('discount_minor', { mode: 'number' }).notNull().default(0),
    taxMinor: bigint('tax_minor', { mode: 'number' }).notNull().default(0),
    deliveryFeeMinor: bigint('delivery_fee_minor', { mode: 'number' }).notNull().default(0),
    totalMinor: bigint('total_minor', { mode: 'number' }).notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
    notes: text('notes'),
    handoverCodeHash: varchar('handover_code_hash', { length: 64 }),
    handoverCodeExpiresAt: timestamp('handover_code_expires_at', { withTimezone: true }),
    handoverCodeUsedAt: timestamp('handover_code_used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'orders_tenant_branch_fk',
      columns: [table.tenantId, table.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'orders_tenant_cart_fk',
      columns: [table.tenantId, table.cartId],
      foreignColumns: [carts.tenantId, carts.id],
    }).onDelete('restrict'),
    unique('orders_tenant_id_unique').on(table.tenantId, table.id),
    uniqueIndex('orders_tenant_order_number_unique').on(table.tenantId, table.orderNumber),
    uniqueIndex('orders_tenant_customer_idempotency_unique').on(
      table.tenantId,
      table.customerId,
      table.idempotencyKey,
    ),
    index('orders_tenant_customer_created_idx').on(
      table.tenantId,
      table.customerId,
      table.createdAt,
    ),
    index('orders_tenant_branch_status_idx').on(table.tenantId, table.branchId, table.status),
    check('orders_subtotal_non_negative', sql`${table.subtotalMinor} >= 0`),
    check('orders_total_non_negative', sql`${table.totalMinor} >= 0`),
  ],
);

export const payments = pgTable(
  'payments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    orderId: uuid('order_id').notNull(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    provider: varchar('provider', { length: 40 }).notNull(),
    transactionId: varchar('transaction_id', { length: 30 }).notNull(),
    validationId: varchar('validation_id', { length: 100 }),
    sessionKey: varchar('session_key', { length: 255 }),
    gatewayUrl: text('gateway_url'),
    status: varchar('status', { length: 20 }).notNull().default('pending'),
    riskLevel: integer('risk_level'),
    amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
    currency: varchar('currency', { length: 3 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'payments_tenant_order_fk',
      columns: [table.tenantId, table.orderId],
      foreignColumns: [orders.tenantId, orders.id],
    }).onDelete('restrict'),
    uniqueIndex('payments_transaction_id_unique').on(table.transactionId),
    index('payments_tenant_order_created_idx').on(table.tenantId, table.orderId, table.createdAt),
    check(
      'payments_status_valid',
      sql`${table.status} in ('pending', 'valid', 'failed', 'cancelled', 'review')`,
    ),
    check('payments_amount_positive', sql`${table.amountMinor} > 0`),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    orderId: uuid('order_id').notNull(),
    branchProductId: uuid('branch_product_id').notNull(),
    productName: varchar('product_name', { length: 255 }).notNull(),
    variantName: varchar('variant_name', { length: 255 }),
    sku: varchar('sku', { length: 100 }),
    quantity: numeric('quantity', { precision: 12, scale: 3 }).notNull(),
    unitPriceMinor: bigint('unit_price_minor', { mode: 'number' }).notNull(),
    discountMinor: bigint('discount_minor', { mode: 'number' }).notNull().default(0),
    taxMinor: bigint('tax_minor', { mode: 'number' }).notNull().default(0),
    lineTotalMinor: bigint('line_total_minor', { mode: 'number' }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'order_items_tenant_order_fk',
      columns: [table.tenantId, table.orderId],
      foreignColumns: [orders.tenantId, orders.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'order_items_tenant_branch_product_fk',
      columns: [table.tenantId, table.branchProductId],
      foreignColumns: [branchProducts.tenantId, branchProducts.id],
    }).onDelete('restrict'),
    index('order_items_tenant_order_idx').on(table.tenantId, table.orderId),
    check('order_items_quantity_positive', sql`${table.quantity} > 0`),
    check('order_items_unit_price_non_negative', sql`${table.unitPriceMinor} >= 0`),
    check('order_items_line_total_non_negative', sql`${table.lineTotalMinor} >= 0`),
  ],
);

export const orderStatusHistory = pgTable(
  'order_status_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    orderId: uuid('order_id').notNull(),
    fromStatus: orderStatusEnum('from_status'),
    toStatus: orderStatusEnum('to_status').notNull(),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    reason: varchar('reason', { length: 500 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'order_status_history_tenant_order_fk',
      columns: [table.tenantId, table.orderId],
      foreignColumns: [orders.tenantId, orders.id],
    }).onDelete('cascade'),
    index('order_status_history_tenant_order_created_idx').on(
      table.tenantId,
      table.orderId,
      table.createdAt,
    ),
  ],
);

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
    requestHash: varchar('request_hash', { length: 64 }).notNull(),
    resourceType: varchar('resource_type', { length: 30 }).notNull(),
    resourceId: uuid('resource_id'),
    responseStatus: integer('response_status'),
    responseBody: jsonb('response_body'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idempotency_keys_tenant_customer_key_unique').on(
      table.tenantId,
      table.customerId,
      table.idempotencyKey,
    ),
    index('idempotency_keys_tenant_resource_idx').on(
      table.tenantId,
      table.resourceType,
      table.resourceId,
    ),
  ],
);

// --- Phase 6: Customer notifications, push tokens & phone OTP auth ---

export const pushPlatformEnum = pgEnum('push_platform', ['expo', 'ios', 'android', 'web']);

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    orderId: uuid('order_id'),
    type: varchar('type', { length: 64 }).notNull(),
    title: varchar('title', { length: 160 }).notNull(),
    body: varchar('body', { length: 500 }).notNull(),
    data: jsonb('data').$type<Record<string, unknown>>().notNull().default({}),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'notifications_tenant_order_fk',
      columns: [table.tenantId, table.orderId],
      foreignColumns: [orders.tenantId, orders.id],
    }).onDelete('cascade'),
    index('notifications_tenant_user_created_idx').on(
      table.tenantId,
      table.userId,
      table.createdAt,
    ),
    index('notifications_tenant_user_unread_idx')
      .on(table.tenantId, table.userId)
      .where(sql`${table.readAt} is null`),
    index('notifications_tenant_order_idx').on(table.tenantId, table.orderId),
  ],
);

export const pushDeviceTokens = pgTable(
  'push_device_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    token: varchar('token', { length: 255 }).notNull(),
    platform: pushPlatformEnum('platform').notNull(),
    deviceLabel: varchar('device_label', { length: 120 }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('push_device_tokens_tenant_user_token_unique').on(
      table.tenantId,
      table.userId,
      table.token,
    ),
    index('push_device_tokens_tenant_user_active_idx').on(
      table.tenantId,
      table.userId,
      table.isActive,
    ),
  ],
);

export const phoneOtpChallenges = pgTable(
  'phone_otp_challenges',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    phone: varchar('phone', { length: 32 }).notNull(),
    codeHash: varchar('code_hash', { length: 64 }).notNull(),
    codeSalt: varchar('code_salt', { length: 32 }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('phone_otp_challenges_phone_created_idx').on(table.phone, table.createdAt),
    check('phone_otp_challenges_attempts_non_negative', sql`${table.attempts} >= 0`),
    check('phone_otp_challenges_max_attempts_positive', sql`${table.maxAttempts} >= 1`),
  ],
);

// --- Phase 7: POS and CSV integrations ---

export const posConnectionTypeEnum = pgEnum('pos_connection_type', ['csv', 'api', 'webhook']);
export const posConnectionStatusEnum = pgEnum('pos_connection_status', [
  'configured',
  'active',
  'disabled',
  'error',
]);
export const posSyncJobTypeEnum = pgEnum('pos_sync_job_type', [
  'products_import',
  'stock_import',
  'order_export',
  'reconciliation',
]);
export const posSyncJobStatusEnum = pgEnum('pos_sync_job_status', [
  'queued',
  'running',
  'completed',
  'failed',
  'cancelled',
]);

export const posConnections = pgTable(
  'pos_connections',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id'),
    providerName: varchar('provider_name', { length: 80 }).notNull(),
    connectionType: posConnectionTypeEnum('connection_type').notNull(),
    encryptedCredentials: jsonb('encrypted_credentials'),
    status: posConnectionStatusEnum('status').notNull().default('configured'),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'pos_connections_tenant_branch_fk',
      columns: [table.tenantId, table.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('cascade'),
    unique('pos_connections_tenant_id_unique').on(table.tenantId, table.id),
    uniqueIndex('pos_connections_tenant_provider_branch_unique').on(
      table.tenantId,
      table.providerName,
      table.branchId,
    ),
    index('pos_connections_tenant_status_idx').on(table.tenantId, table.status),
  ],
);

export const posSyncJobs = pgTable(
  'pos_sync_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    posConnectionId: uuid('pos_connection_id').notNull(),
    branchId: uuid('branch_id'),
    jobType: posSyncJobTypeEnum('job_type').notNull(),
    status: posSyncJobStatusEnum('status').notNull().default('queued'),
    idempotencyKey: varchar('idempotency_key', { length: 128 }),
    sourceFileHash: varchar('source_file_hash', { length: 64 }),
    payload: jsonb('payload').notNull().default('{}'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    recordsTotal: integer('records_total').notNull().default(0),
    recordsSuccess: integer('records_success').notNull().default(0),
    recordsFailed: integer('records_failed').notNull().default(0),
    errorSummary: jsonb('error_summary'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'pos_sync_jobs_tenant_connection_fk',
      columns: [table.tenantId, table.posConnectionId],
      foreignColumns: [posConnections.tenantId, posConnections.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'pos_sync_jobs_tenant_branch_fk',
      columns: [table.tenantId, table.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('cascade'),
    uniqueIndex('pos_sync_jobs_tenant_idempotency_unique')
      .on(table.tenantId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} is not null`),
    index('pos_sync_jobs_tenant_status_idx').on(table.tenantId, table.status),
  ],
);

export const externalProductMappings = pgTable(
  'external_product_mappings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    posConnectionId: uuid('pos_connection_id').notNull(),
    branchProductId: uuid('branch_product_id').notNull(),
    externalProductId: varchar('external_product_id', { length: 128 }).notNull(),
    externalSku: varchar('external_sku', { length: 80 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'external_mappings_tenant_connection_fk',
      columns: [table.tenantId, table.posConnectionId],
      foreignColumns: [posConnections.tenantId, posConnections.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'external_mappings_tenant_branch_product_fk',
      columns: [table.tenantId, table.branchProductId],
      foreignColumns: [branchProducts.tenantId, branchProducts.id],
    }).onDelete('cascade'),
    uniqueIndex('external_mappings_connection_external_unique').on(
      table.posConnectionId,
      table.externalProductId,
    ),
  ],
);

// --- Phase 8: SaaS operations and subscriptions ---

export const subscriptionStatusEnum = pgEnum('subscription_status', [
  'trial',
  'active',
  'past_due',
  'canceled',
  'suspended',
]);

export const subscriptionPlans = pgTable(
  'subscription_plans',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    key: varchar('key', { length: 64 }).notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    monthlyPrice: numeric('monthly_price', { precision: 12, scale: 2 }).notNull().default('0'),
    currency: varchar('currency', { length: 3 }).notNull().default('BDT'),
    features: jsonb('features').notNull().default('{}'),
    limits: jsonb('limits').notNull().default('{}'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('subscription_plans_key_unique').on(table.key),
    index('subscription_plans_active_idx').on(table.isActive),
  ],
);

export const tenantSubscriptions = pgTable(
  'tenant_subscriptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    planId: uuid('plan_id')
      .notNull()
      .references(() => subscriptionPlans.id, { onDelete: 'restrict' }),
    status: subscriptionStatusEnum('status').notNull().default('trial'),
    trialEndsAt: timestamp('trial_ends_at', { withTimezone: true }),
    currentPeriodEndsAt: timestamp('current_period_ends_at', { withTimezone: true }),
    canceledAt: timestamp('canceled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('tenant_subscriptions_tenant_unique').on(table.tenantId),
    index('tenant_subscriptions_status_idx').on(table.status),
  ],
);

// --- Phase 9: Saved lists and reorder ---

export const savedLists = pgTable(
  'saved_lists',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id').notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'saved_lists_tenant_branch_fk',
      columns: [table.tenantId, table.branchId],
      foreignColumns: [branches.tenantId, branches.id],
    }).onDelete('cascade'),
    unique('saved_lists_tenant_id_unique').on(table.tenantId, table.id),
    index('saved_lists_tenant_customer_idx').on(table.tenantId, table.customerId),
  ],
);

export const savedListItems = pgTable(
  'saved_list_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    savedListId: uuid('saved_list_id').notNull(),
    branchProductId: uuid('branch_product_id').notNull(),
    quantity: numeric('quantity', { precision: 12, scale: 3 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: 'saved_list_items_tenant_list_fk',
      columns: [table.tenantId, table.savedListId],
      foreignColumns: [savedLists.tenantId, savedLists.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'saved_list_items_tenant_branch_product_fk',
      columns: [table.tenantId, table.branchProductId],
      foreignColumns: [branchProducts.tenantId, branchProducts.id],
    }).onDelete('restrict'),
    uniqueIndex('saved_list_items_list_branch_product_unique').on(
      table.savedListId,
      table.branchProductId,
    ),
    index('saved_list_items_tenant_list_idx').on(table.tenantId, table.savedListId),
    check('saved_list_items_quantity_positive', sql`${table.quantity} > 0`),
  ],
);

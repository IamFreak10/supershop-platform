import { z } from 'zod';

export const healthResponseSchema = z.object({ status: z.literal('ok') });
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const uuidSchema = z.string().uuid();

export const apiErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  details: z.record(z.unknown()),
  requestId: z.string().optional(),
});
export type ApiErrorResponse = z.infer<typeof apiErrorSchema>;

export const roleKeySchema = z.enum(['owner', 'manager', 'seller', 'delivery_staff']);
export type RoleKey = z.infer<typeof roleKeySchema>;

export const permissionKeySchema = z.enum([
  'tenant.read',
  'tenant.manage',
  'branch.read',
  'branch.manage',
  'staff.read',
  'staff.manage',
  'order.read',
  'order.accept',
  'order.reject',
  'order.pick',
  'order.pack',
  'order.dispatch',
  'order.complete',
  'inventory.read',
  'inventory.adjust',
  'product.read',
  'product.update',
]);
export type PermissionKey = z.infer<typeof permissionKeySchema>;

export const tenantStatusSchema = z.enum(['trial', 'active', 'suspended', 'closed']);
export const memberStatusSchema = z.enum(['active', 'invited', 'suspended']);
export const branchMemberStatusSchema = z.enum(['active', 'inactive']);

// --- Auth ---

export const registerRequestSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email()
      .max(255)
      .transform((v) => v.toLowerCase()),
    password: z.string().min(8).max(128),
    displayName: z.string().trim().min(2).max(120),
    phone: z.string().trim().min(6).max(32).optional(),
  })
  .strict();
export type RegisterRequest = z.infer<typeof registerRequestSchema>;

export const loginRequestSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email()
      .max(255)
      .transform((v) => v.toLowerCase()),
    password: z.string().min(1).max(128),
  })
  .strict();
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const refreshRequestSchema = z
  .object({
    refreshToken: z.string().min(16).max(256).optional(),
  })
  .strict();
export type RefreshRequest = z.infer<typeof refreshRequestSchema>;

// --- Public store ---

export const publicStoreSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  slug: z.string(),
  logoUrl: z.string().nullable(),
  primaryColor: z.string(),
  secondaryColor: z.string(),
  timezone: z.string(),
});
export type PublicStore = z.infer<typeof publicStoreSchema>;

export const publicBranchSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  code: z.string(),
  address: z.string(),
  phone: z.string().nullable(),
  latitude: z.string().nullable(),
  longitude: z.string().nullable(),
});
export type PublicBranch = z.infer<typeof publicBranchSchema>;

// --- Merchant tenant & branches ---

export const updateTenantRequestSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    logoUrl: z.string().url().nullable().optional(),
    primaryColor: z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
    secondaryColor: z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
    timezone: z.string().trim().min(3).max(64).optional(),
  })
  .strip();
export type UpdateTenantRequest = z.infer<typeof updateTenantRequestSchema>;

export const createBranchRequestSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    code: z
      .string()
      .trim()
      .min(2)
      .max(32)
      .regex(/^[A-Za-z0-9_-]+$/)
      .transform((v) => v.toUpperCase()),
    address: z.string().trim().min(4).max(500),
    phone: z.string().trim().min(6).max(32).nullable().optional(),
    latitude: z.string().trim().max(20).nullable().optional(),
    longitude: z.string().trim().max(20).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strip();
export type CreateBranchRequest = z.infer<typeof createBranchRequestSchema>;

export const updateBranchRequestSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    address: z.string().trim().min(4).max(500).optional(),
    phone: z.string().trim().min(6).max(32).nullable().optional(),
    latitude: z.string().trim().max(20).nullable().optional(),
    longitude: z.string().trim().max(20).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strip();
export type UpdateBranchRequest = z.infer<typeof updateBranchRequestSchema>;

// --- Merchant staff ---

export const createStaffRequestSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email()
      .max(255)
      .transform((v) => v.toLowerCase()),
    displayName: z.string().trim().min(2).max(120),
    password: z.string().min(8).max(128).optional(),
    phone: z.string().trim().min(6).max(32).optional(),
    role: roleKeySchema,
    branchIds: z.array(uuidSchema).default([]),
  })
  .strip();
export type CreateStaffRequest = z.infer<typeof createStaffRequestSchema>;

export const updateStaffRequestSchema = z
  .object({
    status: memberStatusSchema.optional(),
    role: roleKeySchema.optional(),
    branchIds: z.array(uuidSchema).optional(),
  })
  .strip();
export type UpdateStaffRequest = z.infer<typeof updateStaffRequestSchema>;

// --- Day 3: Catalog & branch pricing ---

export const moneyDecimalSchema = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,2})?$/, 'Money must be a non-negative decimal string with up to 2 places.');

export const slugSchema = z
  .string()
  .trim()
  .min(2)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase kebab-case.');

export const createCategoryRequestSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    slug: slugSchema,
    parentId: uuidSchema.nullable().optional(),
    sortOrder: z.number().int().min(0).max(10000).optional(),
    isActive: z.boolean().optional(),
  })
  .strip();
export type CreateCategoryRequest = z.infer<typeof createCategoryRequestSchema>;

export const updateCategoryRequestSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    parentId: uuidSchema.nullable().optional(),
    sortOrder: z.number().int().min(0).max(10000).optional(),
    isActive: z.boolean().optional(),
  })
  .strip();
export type UpdateCategoryRequest = z.infer<typeof updateCategoryRequestSchema>;

export const createProductRequestSchema = z
  .object({
    name: z.string().trim().min(2).max(200),
    slug: slugSchema,
    description: z.string().trim().max(2000).nullable().optional(),
    brand: z.string().trim().max(120).nullable().optional(),
    barcode: z.string().trim().max(80).nullable().optional(),
    baseUnit: z.string().trim().min(1).max(32),
    imageUrl: z.string().url().nullable().optional(),
    imageKey: z.string().trim().max(500).nullable().optional(),
    isActive: z.boolean().optional(),
    categoryIds: z.array(uuidSchema).default([]),
  })
  .strip();
export type CreateProductRequest = z.infer<typeof createProductRequestSchema>;

export const updateProductRequestSchema = z
  .object({
    name: z.string().trim().min(2).max(200).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    brand: z.string().trim().max(120).nullable().optional(),
    barcode: z.string().trim().max(80).nullable().optional(),
    baseUnit: z.string().trim().min(1).max(32).optional(),
    imageUrl: z.string().url().nullable().optional(),
    imageKey: z.string().trim().max(500).nullable().optional(),
    isActive: z.boolean().optional(),
    categoryIds: z.array(uuidSchema).optional(),
  })
  .strip();
export type UpdateProductRequest = z.infer<typeof updateProductRequestSchema>;

export const createVariantRequestSchema = z
  .object({
    sku: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .transform((v) => v.toUpperCase()),
    variantName: z.string().trim().min(1).max(120),
    unitValue: z
      .string()
      .trim()
      .regex(/^\d+(\.\d{1,3})?$/, 'Unit value must be a non-negative decimal.'),
    unitLabel: z.string().trim().min(1).max(32),
    barcode: z.string().trim().max(80).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strip();
export type CreateVariantRequest = z.infer<typeof createVariantRequestSchema>;

export const upsertBranchProductRequestSchema = z
  .object({
    productId: uuidSchema,
    variantId: uuidSchema.nullable().optional(),
    sellingPrice: moneyDecimalSchema,
    compareAtPrice: moneyDecimalSchema.nullable().optional(),
    isAvailable: z.boolean().default(true),
    isSellable: z.boolean().default(true),
  })
  .strip();
export type UpsertBranchProductRequest = z.infer<typeof upsertBranchProductRequestSchema>;

export const signedUploadRequestSchema = z
  .object({
    fileName: z.string().trim().min(1).max(160),
    contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    sizeBytes: z
      .number()
      .int()
      .positive()
      .max(5 * 1024 * 1024),
  })
  .strip();
export type SignedUploadRequest = z.infer<typeof signedUploadRequestSchema>;

export const MAX_PRODUCT_IMAGES = 6;

export const addProductImageRequestSchema = z
  .object({
    imageKey: z.string().trim().min(1).max(500),
    variantId: uuidSchema.nullable().optional(),
  })
  .strip();
export type AddProductImageRequest = z.infer<typeof addProductImageRequestSchema>;

export const reorderProductImagesRequestSchema = z
  .object({
    imageIds: z.array(uuidSchema).min(1).max(MAX_PRODUCT_IMAGES),
  })
  .strip();
export type ReorderProductImagesRequest = z.infer<typeof reorderProductImagesRequestSchema>;

export const catalogQuerySchema = z.object({
  category: z.string().trim().max(120).optional(),
  search: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type CatalogQuery = z.infer<typeof catalogQuerySchema>;

// --- Day 4: Inventory ledger & atomic reservations ---

export const quantityDecimalSchema = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,3})?$/, 'Quantity must be a non-negative decimal with up to 3 places.');

export const positiveQuantityDecimalSchema = quantityDecimalSchema.refine(
  (value) => Number(value) > 0,
  'Quantity must be greater than zero.',
);

export const signedQuantityDecimalSchema = z
  .string()
  .trim()
  .regex(/^-?\d+(\.\d{1,3})?$/, 'Quantity delta must be a decimal with up to 3 places.')
  .refine((value) => Number(value) !== 0, 'Quantity delta cannot be zero.');

export const inventoryTransactionTypeSchema = z.enum([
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
export type InventoryTransactionType = z.infer<typeof inventoryTransactionTypeSchema>;

export const manualInventoryTransactionTypeSchema = z.enum([
  'opening',
  'receive',
  'adjustment',
  'return',
  'waste',
  'count',
]);
export type ManualInventoryTransactionType = z.infer<typeof manualInventoryTransactionTypeSchema>;

export const stockReservationStatusSchema = z.enum(['active', 'released', 'consumed', 'expired']);
export type StockReservationStatus = z.infer<typeof stockReservationStatusSchema>;

export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(4)
  .max(128)
  .regex(/^[A-Za-z0-9._:-]+$/, 'Idempotency key contains invalid characters.');

export const inventoryQuerySchema = z.object({
  branchProductId: uuidSchema.optional(),
  lowStockOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type InventoryQuery = z.infer<typeof inventoryQuerySchema>;

export const inventoryTransactionsQuerySchema = z.object({
  branchProductId: uuidSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type InventoryTransactionsQuery = z.infer<typeof inventoryTransactionsQuerySchema>;

export const updateInventoryThresholdRequestSchema = z
  .object({
    lowStockThreshold: quantityDecimalSchema.nullable(),
  })
  .strip();
export type UpdateInventoryThresholdRequest = z.infer<typeof updateInventoryThresholdRequestSchema>;

export const adjustInventoryRequestSchema = z
  .object({
    branchProductId: uuidSchema,
    transactionType: manualInventoryTransactionTypeSchema,
    quantityDelta: signedQuantityDecimalSchema,
    idempotencyKey: idempotencyKeySchema,
    referenceType: z.string().trim().max(64).optional(),
    referenceId: uuidSchema.optional(),
    note: z.string().trim().max(500).optional(),
  })
  .strip();
export type AdjustInventoryRequest = z.infer<typeof adjustInventoryRequestSchema>;

export const createReservationRequestSchema = z
  .object({
    branchProductId: uuidSchema,
    quantity: positiveQuantityDecimalSchema,
    idempotencyKey: idempotencyKeySchema,
    orderId: uuidSchema.optional(),
    orderItemId: uuidSchema.optional(),
    ttlSeconds: z.number().int().min(30).max(86400).default(900),
    note: z.string().trim().max(500).optional(),
  })
  .strip();
export type CreateReservationRequest = z.infer<typeof createReservationRequestSchema>;

export const transitionReservationRequestSchema = z
  .object({
    idempotencyKey: idempotencyKeySchema.optional(),
    note: z.string().trim().max(500).optional(),
  })
  .strip();
export type TransitionReservationRequest = z.infer<typeof transitionReservationRequestSchema>;

// --- Day 5: Cart, server quote, COD/pickup checkout & orders ---

export const safeMinorMoneySchema = z
  .number()
  .int()
  .min(0)
  .refine(Number.isSafeInteger, 'Amount must be a safe integer in minor units.');

export const cartStatusSchema = z.enum(['active', 'converted', 'abandoned']);
export type CartStatus = z.infer<typeof cartStatusSchema>;

export const fulfillmentMethodSchema = z.enum(['delivery', 'pickup']);
export type FulfillmentMethod = z.infer<typeof fulfillmentMethodSchema>;

export const paymentMethodSchema = z.enum(['cod', 'pay_at_pickup', 'sslcommerz_sandbox']);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

export const orderStatusSchema = z.enum([
  'pending',
  'confirmed',
  'processing',
  'ready_for_pickup',
  'dispatched',
  'completed',
  'cancelled',
]);
export type OrderStatus = z.infer<typeof orderStatusSchema>;

export const paymentStatusSchema = z.enum(['unpaid', 'paid', 'refunded']);
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;

export const getCartQuerySchema = z.object({
  branchId: uuidSchema,
});
export type GetCartQuery = z.infer<typeof getCartQuerySchema>;

export const addCartItemRequestSchema = z
  .object({
    branchId: uuidSchema,
    branchProductId: uuidSchema,
    quantity: positiveQuantityDecimalSchema,
    expectedVersion: z.number().int().min(1).optional(),
  })
  .strip();
export type AddCartItemRequest = z.infer<typeof addCartItemRequestSchema>;

export const updateCartItemRequestSchema = z
  .object({
    quantity: positiveQuantityDecimalSchema,
    expectedVersion: z.number().int().min(1),
  })
  .strip();
export type UpdateCartItemRequest = z.infer<typeof updateCartItemRequestSchema>;

export const removeCartItemQuerySchema = z.object({
  expectedVersion: z.coerce.number().int().min(1),
});
export type RemoveCartItemQuery = z.infer<typeof removeCartItemQuerySchema>;

export const checkoutQuoteRequestSchema = z
  .object({
    cartId: uuidSchema,
    expectedVersion: z.number().int().min(1),
    fulfillmentMethod: fulfillmentMethodSchema,
    pickupBranchId: uuidSchema.optional(),
  })
  .strip();
export type CheckoutQuoteRequest = z.infer<typeof checkoutQuoteRequestSchema>;

export const checkoutRequestSchema = z
  .object({
    cartId: uuidSchema,
    expectedVersion: z.number().int().min(1),
    fulfillmentMethod: fulfillmentMethodSchema,
    paymentMethod: paymentMethodSchema,
    pickupBranchId: uuidSchema.optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .strip();
export type CheckoutRequest = z.infer<typeof checkoutRequestSchema>;

export const storeOrdersQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type StoreOrdersQuery = z.infer<typeof storeOrdersQuerySchema>;

export const merchantOrdersQuerySchema = z.object({
  status: orderStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type MerchantOrdersQuery = z.infer<typeof merchantOrdersQuerySchema>;

export const orderTransitionRequestSchema = z
  .object({
    status: z.enum([
      'confirmed',
      'processing',
      'ready_for_pickup',
      'dispatched',
      'completed',
      'cancelled',
    ]),
    reason: z.string().trim().max(500).optional(),
    handoverCode: z
      .string()
      .trim()
      .regex(/^\d{6}$/)
      .optional(),
  })
  .strip();
export type OrderTransitionRequest = z.infer<typeof orderTransitionRequestSchema>;

// --- Phase 6: Phone OTP auth, in-app notifications & push tokens ---

export const phoneSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s()-]/g, ''))
  .refine((value) => /^\+?[0-9]{8,15}$/.test(value), 'Enter a valid phone number (8-15 digits).');

export const sendOtpRequestSchema = z
  .object({
    phone: phoneSchema,
  })
  .strict();
export type SendOtpRequest = z.infer<typeof sendOtpRequestSchema>;

export const verifyOtpRequestSchema = z
  .object({
    phone: phoneSchema,
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Verification code must be 6 digits.'),
    displayName: z.string().trim().min(2).max(120).optional(),
  })
  .strict();
export type VerifyOtpRequest = z.infer<typeof verifyOtpRequestSchema>;

export const pushPlatformSchema = z.enum(['expo', 'ios', 'android', 'web']);
export type PushPlatform = z.infer<typeof pushPlatformSchema>;

export const notificationsQuerySchema = z.object({
  unreadOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export type NotificationsQuery = z.infer<typeof notificationsQuerySchema>;

export const registerPushTokenRequestSchema = z
  .object({
    token: z.string().trim().min(10).max(255),
    platform: pushPlatformSchema,
    deviceLabel: z.string().trim().min(1).max(120).optional(),
  })
  .strip();
export type RegisterPushTokenRequest = z.infer<typeof registerPushTokenRequestSchema>;

export const unregisterPushTokenRequestSchema = z
  .object({
    token: z.string().trim().min(10).max(255),
  })
  .strip();
export type UnregisterPushTokenRequest = z.infer<typeof unregisterPushTokenRequestSchema>;

// --- Phase 7: POS and CSV integrations ---

export const posConnectionTypeSchema = z.enum(['csv', 'api', 'webhook']);
export type PosConnectionType = z.infer<typeof posConnectionTypeSchema>;

export const posConnectionStatusSchema = z.enum(['configured', 'active', 'disabled', 'error']);
export type PosConnectionStatus = z.infer<typeof posConnectionStatusSchema>;

export const createPosConnectionRequestSchema = z
  .object({
    providerName: z.string().trim().min(2).max(80),
    connectionType: posConnectionTypeSchema,
    branchId: uuidSchema.nullable().optional(),
  })
  .strip();
export type CreatePosConnectionRequest = z.infer<typeof createPosConnectionRequestSchema>;

export const posImportRequestSchema = z
  .object({
    branchId: uuidSchema,
    posConnectionId: uuidSchema.optional(),
    csv: z.string().trim().min(1).max(5_000_000),
    dryRun: z.boolean().optional(),
    idempotencyKey: z.string().trim().min(8).max(128).optional(),
  })
  .strip();
export type PosImportRequest = z.infer<typeof posImportRequestSchema>;

export const posImportRowErrorSchema = z.object({
  rowNumber: z.number().int().min(1),
  reason: z.string(),
  field: z.string().optional(),
  value: z.string().optional(),
});
export type PosImportRowError = z.infer<typeof posImportRowErrorSchema>;

// --- Phase 8: SaaS operations and tenant onboarding ---

export const subscriptionStatusSchema = z.enum([
  'trial',
  'active',
  'past_due',
  'canceled',
  'suspended',
]);
export type SubscriptionStatus = z.infer<typeof subscriptionStatusSchema>;

export const createTenantOnboardingRequestSchema = z
  .object({
    tenantName: z.string().trim().min(2).max(120),
    tenantSlug: slugSchema,
    timezone: z.string().trim().min(3).max(64).default('Asia/Dhaka'),
    branchName: z.string().trim().min(2).max(120),
    branchCode: z
      .string()
      .trim()
      .min(2)
      .max(32)
      .regex(/^[A-Za-z0-9_-]+$/)
      .transform((value) => value.toUpperCase()),
    branchAddress: z.string().trim().min(4).max(500),
  })
  .strict();
export type CreateTenantOnboardingRequest = z.infer<typeof createTenantOnboardingRequestSchema>;

// --- Phase 9: Saved lists and reorder ---

export const createSavedListRequestSchema = z
  .object({
    branchId: uuidSchema,
    name: z.string().trim().min(1).max(120),
  })
  .strict();
export type CreateSavedListRequest = z.infer<typeof createSavedListRequestSchema>;

export const addSavedListItemRequestSchema = z
  .object({
    branchProductId: uuidSchema,
    quantity: positiveQuantityDecimalSchema,
  })
  .strict();
export type AddSavedListItemRequest = z.infer<typeof addSavedListItemRequestSchema>;

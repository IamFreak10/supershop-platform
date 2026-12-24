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

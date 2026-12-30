export type RoleKey = 'owner' | 'manager' | 'seller' | 'delivery_staff';

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'processing'
  | 'ready_for_pickup'
  | 'dispatched'
  | 'completed'
  | 'cancelled';

export type ManualTransactionType =
  'opening' | 'receive' | 'adjustment' | 'return' | 'waste' | 'count';

export interface AuthUser {
  id: string;
  email: string | null;
  phone: string | null;
  displayName: string;
}

export interface MembershipSummary {
  tenantMemberId: string;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  tenantStatus: string;
  memberStatus: string;
  roles: string[];
  permissions: string[];
  assignedBranchIds: string[];
}

export interface AuthMeResponse {
  user: AuthUser;
  memberships: MembershipSummary[];
}

export interface AuthLoginResponse {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
}

export interface MerchantTenant {
  id: string;
  name: string;
  slug: string;
  status: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  timezone: string;
}

export interface Branch {
  id: string;
  tenantId: string;
  name: string;
  code: string;
  address: string;
  phone: string | null;
  latitude: string | null;
  longitude: string | null;
  isActive: boolean;
}

export interface Category {
  id: string;
  tenantId: string;
  parentId: string | null;
  name: string;
  slug: string;
  sortOrder: string;
  isActive: boolean;
}

export interface ProductVariant {
  id: string;
  productId: string;
  sku: string;
  variantName: string;
  unitValue: string;
  unitLabel: string;
  barcode: string | null;
  isActive: boolean;
}

export interface ProductImage {
  id: string;
  variantId: string | null;
  imageUrl: string;
  sortOrder: number;
}

export interface ProductSummary {
  id: string;
  tenantId: string;
  name: string;
  slug: string;
  description: string | null;
  brand: string | null;
  barcode: string | null;
  baseUnit: string;
  imageUrl: string | null;
  isActive: boolean;
  categoryIds: string[];
  variants: ProductVariant[];
}

export interface ProductDetail extends ProductSummary {
  images: ProductImage[];
}

export interface BranchProductRow {
  id: string;
  branchId: string;
  productId: string;
  variantId: string | null;
  productName: string;
  variantName: string | null;
  sku: string | null;
  sellingPrice: string;
  compareAtPrice: string | null;
  isAvailable: boolean;
  isSellable: boolean;
  updatedAt: string;
}

export interface SignedUploadResult {
  uploadUrl: string;
  objectKey: string;
  publicUrl: string;
  expiresInSeconds: number;
  requiredHeaders: Record<string, string>;
}

export interface InventoryBalanceRow {
  id: string;
  branchId: string;
  branchProductId: string;
  productId: string;
  variantId: string | null;
  productName: string;
  variantName: string | null;
  sku: string | null;
  onHandQty: string;
  reservedQty: string;
  availableQty: string;
  lowStockThreshold: string | null;
  isLowStock: boolean;
  version: number;
  updatedAt: string;
}

export interface InventoryTransactionRow {
  id: string;
  branchId: string;
  branchProductId: string;
  transactionType: string;
  quantityDelta: string;
  referenceType: string | null;
  referenceId: string | null;
  actorUserId: string | null;
  idempotencyKey: string | null;
  note: string | null;
  createdAt: string;
}

export interface MerchantOrderRow {
  id: string;
  orderNumber: string;
  customerId: string;
  fulfillmentMethod: 'delivery' | 'pickup';
  paymentMethod: 'cod' | 'pay_at_pickup';
  status: OrderStatus;
  paymentStatus: 'unpaid' | 'paid' | 'refunded';
  currency: string;
  totalMinor: number;
  createdAt: string;
  updatedAt: string;
}

export interface MerchantOrderDetail {
  order: MerchantOrderRow & {
    subtotalMinor: number;
    discountMinor: number;
    taxMinor: number;
    deliveryFeeMinor: number;
    notes: string | null;
    handoverCodeExpiresAt?: string | null;
  };
  items: Array<{
    id: string;
    productName: string;
    variantName: string | null;
    sku: string | null;
    quantity: string;
    unitPriceMinor: number;
    lineTotalMinor: number;
  }>;
  history: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: string;
    reason: string | null;
    createdAt: string;
  }>;
}

export interface StaffMember {
  id: string;
  userId: string;
  email: string | null;
  phone: string | null;
  displayName: string;
  status: 'active' | 'invited' | 'suspended';
  roles: string[];
  branchIds: string[];
  createdAt: string;
}

export interface PosConnection {
  id: string;
  branchId: string | null;
  providerName: string;
  connectionType: 'csv' | 'api' | 'webhook';
  status: 'configured' | 'active' | 'disabled' | 'error';
  lastSyncedAt: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface PosImportPreview {
  dryRun: boolean;
  recordsTotal: number;
  recordsSuccess: number;
  recordsFailed: number;
  errors: Array<{
    rowNumber: number;
    reason: string;
    field?: string;
    value?: string;
  }>;
  previewRows: Array<Record<string, string>>;
  idempotentReplay?: boolean;
  jobId?: string;
  job: Record<string, unknown>;
}

export interface PosSyncJob {
  id: string;
  posConnectionId: string | null;
  branchId: string;
  jobType: 'products_import' | 'stock_import';
  status: 'pending' | 'running' | 'completed' | 'failed';
  recordsTotal: number;
  recordsSuccess: number;
  recordsFailed: number;
  errorSummary: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface TenantSubscription {
  id: string;
  status: 'trial' | 'active' | 'past_due' | 'canceled' | 'suspended';
  trialEndsAt: string | null;
  currentPeriodEndsAt: string | null;
  canceledAt: string | null;
  plan: {
    id: string;
    key: string;
    name: string;
    monthlyPrice: string;
    currency: string;
    features: Record<string, unknown>;
    limits: Record<string, unknown>;
  };
}

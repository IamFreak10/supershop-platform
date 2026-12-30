import type {
  AuthLoginResponse,
  AuthMeResponse,
  Branch,
  BranchProductRow,
  Category,
  InventoryBalanceRow,
  InventoryTransactionRow,
  ManualTransactionType,
  MerchantOrderDetail,
  MerchantOrderRow,
  MerchantTenant,
  OrderStatus,
  ProductDetail,
  ProductImage,
  ProductSummary,
  ProductVariant,
  RoleKey,
  SignedUploadResult,
  StaffMember,
  PosConnection,
  PosImportPreview,
  PosSyncJob,
  TenantSubscription,
} from './types';

export function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  const base = configured && configured.length > 0 ? configured : 'http://localhost:3000/api/v1';
  return base.replace(/\/+$/, '');
}

export class ApiClientError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export interface RequestContext {
  token?: string | null;
  tenantSlug?: string | null;
}

async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  ctx: RequestContext = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (ctx.token) {
    headers.set('Authorization', `Bearer ${ctx.token}`);
  }
  if (ctx.tenantSlug) {
    headers.set('X-Tenant-Slug', ctx.tenantSlug);
  }

  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      ...init,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiClientError(
      'Unable to reach the API server. Confirm the API is running and CORS allows this origin.',
      0,
      'NETWORK_ERROR',
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  let parsed: unknown = null;
  if (text.length > 0) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const errObj = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    const message =
      typeof errObj.message === 'string'
        ? errObj.message
        : `Request failed with status ${response.status}.`;
    const code = typeof errObj.code === 'string' ? errObj.code : undefined;
    throw new ApiClientError(message, response.status, code);
  }

  return parsed as T;
}

export const adminApi = {
  register: (payload: { email: string; password: string; displayName: string }) =>
    apiRequest<AuthLoginResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (email: string, password: string) =>
    apiRequest<AuthLoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  logout: (ctx: RequestContext) =>
    apiRequest<{ ok: true }>('/auth/logout', { method: 'POST' }, ctx),

  me: (ctx: RequestContext) => apiRequest<AuthMeResponse>('/auth/me', {}, ctx),

  // Tenant & branding
  getTenant: (ctx: RequestContext) => apiRequest<MerchantTenant>('/merchant/tenant', {}, ctx),

  updateTenant: (
    ctx: RequestContext,
    payload: {
      name?: string;
      logoUrl?: string | null;
      primaryColor?: string;
      secondaryColor?: string;
      timezone?: string;
    },
  ) =>
    apiRequest<MerchantTenant>(
      '/merchant/tenant',
      { method: 'PATCH', body: JSON.stringify(payload) },
      ctx,
    ),

  // Branches
  listBranches: (ctx: RequestContext) => apiRequest<Branch[]>('/merchant/branches', {}, ctx),

  createBranch: (
    ctx: RequestContext,
    payload: {
      name: string;
      code: string;
      address: string;
      phone?: string | null;
      isActive?: boolean;
    },
  ) =>
    apiRequest<Branch>(
      '/merchant/branches',
      { method: 'POST', body: JSON.stringify(payload) },
      ctx,
    ),

  updateBranch: (
    ctx: RequestContext,
    branchId: string,
    payload: {
      name?: string;
      address?: string;
      phone?: string | null;
      isActive?: boolean;
    },
  ) =>
    apiRequest<Branch>(
      `/merchant/branches/${branchId}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      ctx,
    ),

  // Staff
  listStaff: (ctx: RequestContext) => apiRequest<StaffMember[]>('/merchant/staff', {}, ctx),

  createStaff: (
    ctx: RequestContext,
    payload: {
      email: string;
      displayName: string;
      password?: string;
      phone?: string;
      role: RoleKey;
      branchIds: string[];
    },
  ) =>
    apiRequest<StaffMember>(
      '/merchant/staff',
      { method: 'POST', body: JSON.stringify(payload) },
      ctx,
    ),

  updateStaff: (
    ctx: RequestContext,
    memberId: string,
    payload: {
      status?: 'active' | 'invited' | 'suspended';
      role?: RoleKey;
      branchIds?: string[];
    },
  ) =>
    apiRequest<StaffMember>(
      `/merchant/staff/${memberId}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      ctx,
    ),

  // Categories
  listCategories: (ctx: RequestContext) => apiRequest<Category[]>('/merchant/categories', {}, ctx),

  createCategory: (
    ctx: RequestContext,
    payload: { name: string; slug: string; sortOrder?: number; isActive?: boolean },
  ) =>
    apiRequest<Category>(
      '/merchant/categories',
      { method: 'POST', body: JSON.stringify(payload) },
      ctx,
    ),

  updateCategory: (
    ctx: RequestContext,
    categoryId: string,
    payload: { name?: string; sortOrder?: number; isActive?: boolean },
  ) =>
    apiRequest<Category>(
      `/merchant/categories/${categoryId}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      ctx,
    ),

  // Products & variants
  listProducts: (ctx: RequestContext) =>
    apiRequest<ProductSummary[]>('/merchant/products', {}, ctx),

  getProduct: (ctx: RequestContext, productId: string) =>
    apiRequest<ProductDetail>(`/merchant/products/${productId}`, {}, ctx),

  createProduct: (
    ctx: RequestContext,
    payload: {
      name: string;
      slug: string;
      description?: string | null;
      brand?: string | null;
      barcode?: string | null;
      baseUnit: string;
      isActive?: boolean;
      categoryIds: string[];
    },
  ) =>
    apiRequest<ProductSummary>(
      '/merchant/products',
      { method: 'POST', body: JSON.stringify(payload) },
      ctx,
    ),

  updateProduct: (
    ctx: RequestContext,
    productId: string,
    payload: {
      name?: string;
      description?: string | null;
      brand?: string | null;
      barcode?: string | null;
      baseUnit?: string;
      isActive?: boolean;
      categoryIds?: string[];
    },
  ) =>
    apiRequest<ProductSummary>(
      `/merchant/products/${productId}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      ctx,
    ),

  createVariant: (
    ctx: RequestContext,
    productId: string,
    payload: {
      sku: string;
      variantName: string;
      unitValue: string;
      unitLabel: string;
      barcode?: string | null;
    },
  ) =>
    apiRequest<ProductVariant>(
      `/merchant/products/${productId}/variants`,
      { method: 'POST', body: JSON.stringify(payload) },
      ctx,
    ),

  // Product multi-image management
  createUploadUrl: (
    ctx: RequestContext,
    payload: {
      fileName: string;
      contentType: 'image/jpeg' | 'image/png' | 'image/webp';
      sizeBytes: number;
    },
  ) =>
    apiRequest<SignedUploadResult>(
      '/merchant/products/upload-url',
      { method: 'POST', body: JSON.stringify(payload) },
      ctx,
    ),

  uploadFileToSignedUrl: async (signed: SignedUploadResult, file: File): Promise<void> => {
    const response = await fetch(signed.uploadUrl, {
      method: 'PUT',
      headers: signed.requiredHeaders,
      body: file,
    });
    if (!response.ok) {
      throw new ApiClientError(
        `Image upload failed with status ${response.status}.`,
        response.status,
      );
    }
  },

  addProductImage: (
    ctx: RequestContext,
    productId: string,
    payload: { imageKey: string; variantId?: string | null },
  ) =>
    apiRequest<ProductImage[]>(
      `/merchant/products/${productId}/images`,
      { method: 'POST', body: JSON.stringify(payload) },
      ctx,
    ),

  reorderProductImages: (ctx: RequestContext, productId: string, imageIds: string[]) =>
    apiRequest<ProductImage[]>(
      `/merchant/products/${productId}/images/order`,
      { method: 'PUT', body: JSON.stringify({ imageIds }) },
      ctx,
    ),

  deleteProductImage: (ctx: RequestContext, productId: string, imageId: string) =>
    apiRequest<ProductImage[]>(
      `/merchant/products/${productId}/images/${imageId}`,
      { method: 'DELETE' },
      ctx,
    ),

  // Branch pricing
  listBranchProducts: (ctx: RequestContext, branchId: string) =>
    apiRequest<BranchProductRow[]>(`/merchant/branches/${branchId}/products`, {}, ctx),

  upsertBranchProduct: (
    ctx: RequestContext,
    branchId: string,
    payload: {
      productId: string;
      variantId?: string | null;
      sellingPrice: string;
      compareAtPrice?: string | null;
      isAvailable: boolean;
      isSellable: boolean;
    },
  ) =>
    apiRequest<BranchProductRow>(
      `/merchant/branches/${branchId}/products`,
      { method: 'PUT', body: JSON.stringify(payload) },
      ctx,
    ),

  // Inventory ledger
  listInventory: (ctx: RequestContext, branchId: string, lowStockOnly = false) =>
    apiRequest<{ branchId: string; items: InventoryBalanceRow[] }>(
      `/merchant/branches/${branchId}/inventory?limit=100&lowStockOnly=${lowStockOnly ? 'true' : 'false'}`,
      {},
      ctx,
    ),

  listInventoryTransactions: (ctx: RequestContext, branchId: string, branchProductId?: string) => {
    const query = branchProductId
      ? `?limit=50&branchProductId=${encodeURIComponent(branchProductId)}`
      : '?limit=50';
    return apiRequest<{ branchId: string; items: InventoryTransactionRow[] }>(
      `/merchant/branches/${branchId}/inventory/transactions${query}`,
      {},
      ctx,
    );
  },

  updateThreshold: (
    ctx: RequestContext,
    branchId: string,
    branchProductId: string,
    lowStockThreshold: string | null,
  ) =>
    apiRequest<InventoryBalanceRow>(
      `/merchant/branches/${branchId}/inventory/${branchProductId}`,
      { method: 'PATCH', body: JSON.stringify({ lowStockThreshold }) },
      ctx,
    ),

  adjustStock: (
    ctx: RequestContext,
    branchId: string,
    payload: {
      branchProductId: string;
      transactionType: ManualTransactionType;
      quantityDelta: string;
      idempotencyKey: string;
      note?: string;
    },
  ) =>
    apiRequest<{ balance: InventoryBalanceRow; transaction: InventoryTransactionRow }>(
      `/merchant/branches/${branchId}/inventory/adjustments`,
      { method: 'POST', body: JSON.stringify(payload) },
      ctx,
    ),

  // Fulfillment orders
  listOrders: (ctx: RequestContext, branchId: string, status?: OrderStatus) => {
    const query = status ? `?limit=100&status=${status}` : '?limit=100';
    return apiRequest<{ items: MerchantOrderRow[] }>(
      `/merchant/branches/${branchId}/orders${query}`,
      {},
      ctx,
    );
  },

  getOrder: (ctx: RequestContext, branchId: string, orderId: string) =>
    apiRequest<MerchantOrderDetail>(`/merchant/branches/${branchId}/orders/${orderId}`, {}, ctx),

  transitionOrder: (
    ctx: RequestContext,
    branchId: string,
    orderId: string,
    payload: {
      status: Exclude<OrderStatus, 'pending'>;
      reason?: string;
      handoverCode?: string;
    },
  ) =>
    apiRequest<MerchantOrderDetail>(
      `/merchant/branches/${branchId}/orders/${orderId}/transition`,
      { method: 'POST', body: JSON.stringify(payload) },
      ctx,
    ),

  // POS CSV imports
  listPosConnections: (ctx: RequestContext) =>
    apiRequest<{ items: PosConnection[] }>('/merchant/pos/connections', {}, ctx),

  createPosConnection: (
    ctx: RequestContext,
    payload: {
      providerName: string;
      connectionType: 'csv' | 'api' | 'webhook';
      branchId?: string | null;
    },
  ) =>
    apiRequest<PosConnection>(
      '/merchant/pos/connections',
      { method: 'POST', body: JSON.stringify(payload) },
      ctx,
    ),

  testPosConnection: (ctx: RequestContext, connectionId: string) =>
    apiRequest<{
      id: string;
      ok: boolean;
      connectionType: string;
      status: string;
      checkedAt: string;
    }>(`/merchant/pos/connections/${connectionId}/test`, { method: 'POST' }, ctx),

  previewOrImportPosProducts: (
    ctx: RequestContext,
    payload: {
      branchId: string;
      posConnectionId?: string;
      csv: string;
      dryRun: boolean;
      idempotencyKey?: string;
    },
  ) =>
    apiRequest<PosImportPreview>(
      '/merchant/pos/import/products',
      { method: 'POST', body: JSON.stringify(payload) },
      ctx,
    ),

  previewOrImportPosStock: (
    ctx: RequestContext,
    payload: {
      branchId: string;
      posConnectionId?: string;
      csv: string;
      dryRun: boolean;
      idempotencyKey?: string;
    },
  ) =>
    apiRequest<PosImportPreview>(
      '/merchant/pos/import/stock',
      { method: 'POST', body: JSON.stringify(payload) },
      ctx,
    ),

  listPosSyncJobs: (ctx: RequestContext) =>
    apiRequest<{ items: PosSyncJob[] }>('/merchant/pos/sync-jobs', {}, ctx),

  retryPosSyncJob: (ctx: RequestContext, jobId: string) =>
    apiRequest<PosImportPreview>(`/merchant/pos/sync-jobs/${jobId}/retry`, { method: 'POST' }, ctx),

  getSubscription: (ctx: RequestContext) =>
    apiRequest<TenantSubscription>('/merchant/tenant/subscription', {}, ctx),

  onboardTenant: (
    ctx: RequestContext,
    payload: {
      tenantName: string;
      tenantSlug: string;
      timezone: string;
      branchName: string;
      branchCode: string;
      branchAddress: string;
    },
  ) =>
    apiRequest<{ ok: true }>(
      '/onboarding/tenant',
      { method: 'POST', body: JSON.stringify(payload) },
      ctx,
    ),
};

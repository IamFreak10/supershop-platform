import { parseDecimalMajorToMinor } from './money';
import type {
  AuthUser,
  BranchInfo,
  Cart,
  CategoryInfo,
  CustomerNotification,
  Order,
  OrderDetail,
  Product,
  ProductImage,
  Quote,
  SavedList,
  StoreInfo,
} from './types';

export type StorefrontConfig = {
  apiBaseUrl: string | undefined;
  defaultTenantSlug: string | undefined;
  defaultBranchId: string | undefined;
};

export function getStorefrontConfig(): StorefrontConfig {
  return {
    apiBaseUrl: process.env.NEXT_PUBLIC_API_URL || undefined,
    defaultTenantSlug: process.env.NEXT_PUBLIC_TENANT_SLUG || undefined,
    defaultBranchId: process.env.NEXT_PUBLIC_BRANCH_ID || undefined,
  };
}

const JSON_HEADERS = { 'Content-Type': 'application/json' };

function requireBaseUrl(config: StorefrontConfig): string {
  if (!config.apiBaseUrl) {
    throw new Error('Storefront API is not configured. Running in demo mode.');
  }
  return config.apiBaseUrl.replace(/\/$/, '');
}

async function request<T>(
  config: StorefrontConfig,
  path: string,
  options: { init?: RequestInit; tenantSlug?: string; token?: string | null } = {},
): Promise<T> {
  const baseUrl = requireBaseUrl(config);
  const headers: Record<string, string> = {
    ...JSON_HEADERS,
    ...((options.init?.headers as Record<string, string> | undefined) ?? {}),
  };
  if (options.tenantSlug) headers['x-tenant-slug'] = options.tenantSlug;
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  const response = await fetch(`${baseUrl}${path}`, {
    ...options.init,
    credentials: 'include',
    headers,
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? `Request failed with status ${response.status}.`);
  }
  return (await response.json()) as T;
}

export function fetchPublicStores(config: StorefrontConfig): Promise<StoreInfo[]> {
  return request<StoreInfo[]>(config, '/stores');
}

export function fetchPublicBranches(
  config: StorefrontConfig,
  tenantSlug: string,
): Promise<BranchInfo[]> {
  return request<BranchInfo[]>(config, `/stores/${encodeURIComponent(tenantSlug)}/branches`);
}

export async function fetchPublicCategories(
  config: StorefrontConfig,
  tenantSlug: string,
): Promise<CategoryInfo[]> {
  const res = await request<{ items: CategoryInfo[] }>(
    config,
    `/stores/${encodeURIComponent(tenantSlug)}/categories`,
  );
  return res.items;
}

type RawCatalogItem = {
  branchProductId: string;
  productId: string;
  name: string;
  description: string | null;
  brand: string | null;
  category?: string | null;
  categories?: Array<{ slug: string; name: string }>;
  imageUrl: string | null;
  images?: ProductImage[];
  variantName: string | null;
  unitLabel: string | null;
  sellingPrice: number | string;
  compareAtPrice: number | string | null;
};

export async function fetchPublicCatalog(
  config: StorefrontConfig,
  tenantSlug: string,
  branchId: string,
): Promise<{ branch: { id: string; name: string; code: string }; items: Product[] }> {
  const raw = await request<{
    branch: { id: string; name: string; code: string };
    items: RawCatalogItem[];
  }>(config, `/stores/${encodeURIComponent(tenantSlug)}/branches/${branchId}/catalog?limit=100`);

  return {
    branch: raw.branch,
    items: raw.items.map((item) => ({
      branchProductId: item.branchProductId,
      productId: item.productId,
      name: item.name,
      description: item.description,
      brand: item.brand,
      category: item.category ?? item.categories?.[0]?.name ?? null,
      categories: item.categories ?? [],
      imageUrl: item.imageUrl,
      images: item.images ?? [],
      variantName: item.variantName,
      unitLabel: item.unitLabel,
      sellingPriceMinor: parseDecimalMajorToMinor(item.sellingPrice),
      compareAtPriceMinor:
        item.compareAtPrice !== null && item.compareAtPrice !== undefined
          ? parseDecimalMajorToMinor(item.compareAtPrice)
          : null,
    })),
  };
}

export function sendOtp(
  config: StorefrontConfig,
  phone: string,
): Promise<{ sent: true; expiresAt: string; devCode?: string }> {
  return request(config, '/auth/send-otp', {
    init: { method: 'POST', body: JSON.stringify({ phone }) },
  });
}

export function verifyOtp(
  config: StorefrontConfig,
  input: { phone: string; code: string; displayName?: string },
): Promise<{ user: AuthUser; accessToken: string }> {
  return request(config, '/auth/verify-otp', {
    init: { method: 'POST', body: JSON.stringify(input) },
  });
}

export function loginWithPassword(
  config: StorefrontConfig,
  input: { email: string; password: string },
): Promise<{ user: AuthUser; accessToken: string }> {
  return request(config, '/auth/login', {
    init: { method: 'POST', body: JSON.stringify(input) },
  });
}

export function logoutSession(config: StorefrontConfig, token: string): Promise<{ ok: true }> {
  return request(config, '/auth/logout', {
    token,
    init: { method: 'POST' },
  });
}

function normalizeCart(raw: Cart): Cart {
  return {
    ...raw,
    items: raw.items.map((item) => ({ ...item, quantity: Number(item.quantity) })),
  };
}

export async function fetchCart(
  config: StorefrontConfig,
  tenantSlug: string,
  branchId: string,
  token: string,
): Promise<Cart> {
  const raw = await request<Cart>(config, `/store/cart?branchId=${branchId}`, {
    tenantSlug,
    token,
  });
  return normalizeCart(raw);
}

export async function addCartItem(
  config: StorefrontConfig,
  tenantSlug: string,
  token: string,
  input: { branchId: string; branchProductId: string; quantity: number; expectedVersion?: number },
): Promise<Cart> {
  const raw = await request<Cart>(config, '/store/cart/items', {
    tenantSlug,
    token,
    init: { method: 'POST', body: JSON.stringify({ ...input, quantity: String(input.quantity) }) },
  });
  return normalizeCart(raw);
}

export async function updateCartItem(
  config: StorefrontConfig,
  tenantSlug: string,
  token: string,
  itemId: string,
  input: { quantity: number; expectedVersion: number },
): Promise<Cart> {
  const raw = await request<Cart>(config, `/store/cart/items/${itemId}`, {
    tenantSlug,
    token,
    init: {
      method: 'PATCH',
      body: JSON.stringify({
        quantity: String(input.quantity),
        expectedVersion: input.expectedVersion,
      }),
    },
  });
  return normalizeCart(raw);
}

export async function removeCartItem(
  config: StorefrontConfig,
  tenantSlug: string,
  token: string,
  itemId: string,
  expectedVersion: number,
): Promise<Cart> {
  const raw = await request<Cart>(
    config,
    `/store/cart/items/${itemId}?expectedVersion=${expectedVersion}`,
    { tenantSlug, token, init: { method: 'DELETE' } },
  );
  return normalizeCart(raw);
}

export function fetchCheckoutQuote(
  config: StorefrontConfig,
  tenantSlug: string,
  token: string,
  input: {
    cartId: string;
    expectedVersion: number;
    fulfillmentMethod: 'delivery' | 'pickup';
    pickupBranchId?: string;
  },
): Promise<Quote> {
  return request<Quote>(config, '/store/checkout/quote', {
    tenantSlug,
    token,
    init: { method: 'POST', body: JSON.stringify(input) },
  });
}

export function submitCheckout(
  config: StorefrontConfig,
  tenantSlug: string,
  token: string,
  input: {
    cartId: string;
    expectedVersion: number;
    fulfillmentMethod: 'delivery' | 'pickup';
    paymentMethod: 'cod' | 'pay_at_pickup' | 'sslcommerz_sandbox';
    pickupBranchId?: string;
    notes?: string;
  },
  idempotencyKey: string,
): Promise<{ order: Order }> {
  return request<{ order: Order }>(config, '/store/checkout', {
    tenantSlug,
    token,
    init: {
      method: 'POST',
      headers: { 'idempotency-key': idempotencyKey },
      body: JSON.stringify(input),
    },
  });
}

export function fetchPaymentMethods(
  config: StorefrontConfig,
  tenantSlug: string,
  token: string,
): Promise<{ methods: string[]; sslcommerzSandboxEnabled: boolean }> {
  return request(config, '/store/payment-methods', { tenantSlug, token });
}

export function startSslcommerzPayment(
  config: StorefrontConfig,
  tenantSlug: string,
  token: string,
  orderId: string,
): Promise<{ orderId: string; transactionId: string; paymentUrl: string }> {
  return request(config, `/store/orders/${orderId}/sslcommerz-session`, {
    tenantSlug,
    token,
    init: { method: 'POST' },
  });
}

export async function fetchOrders(
  config: StorefrontConfig,
  tenantSlug: string,
  token: string,
): Promise<Order[]> {
  const res = await request<{ items: Order[] }>(config, '/store/orders?limit=50', {
    tenantSlug,
    token,
  });
  return res.items;
}

export function fetchOrderDetail(
  config: StorefrontConfig,
  tenantSlug: string,
  token: string,
  orderId: string,
): Promise<OrderDetail> {
  return request<OrderDetail>(config, `/store/orders/${orderId}`, { tenantSlug, token });
}

export function reorderOrder(
  config: StorefrontConfig,
  tenantSlug: string,
  token: string,
  orderId: string,
): Promise<{
  orderId: string;
  cart: Cart;
  addedCount: number;
  skipped: Array<{ branchProductId: string; reason: string }>;
}> {
  return request<{
    orderId: string;
    cart: Cart;
    addedCount: number;
    skipped: Array<{ branchProductId: string; reason: string }>;
  }>(config, `/store/orders/${orderId}/reorder`, {
    tenantSlug,
    token,
    init: { method: 'POST' },
  }).then(normalizeReorderResult);
}

function normalizeReorderResult(raw: {
  orderId: string;
  cart: Cart;
  addedCount: number;
  skipped: Array<{ branchProductId: string; reason: string }>;
}): {
  orderId: string;
  cart: Cart;
  addedCount: number;
  skipped: Array<{ branchProductId: string; reason: string }>;
} {
  return { ...raw, cart: normalizeCart(raw.cart) };
}

export function fetchSavedLists(
  config: StorefrontConfig,
  tenantSlug: string,
  token: string,
): Promise<SavedList[]> {
  return request<{ items: SavedList[] }>(config, '/store/saved-lists', {
    tenantSlug,
    token,
  }).then((result) => result.items);
}

export function createSavedList(
  config: StorefrontConfig,
  tenantSlug: string,
  token: string,
  input: { branchId: string; name: string },
): Promise<SavedList> {
  return request<SavedList>(config, '/store/saved-lists', {
    tenantSlug,
    token,
    init: { method: 'POST', body: JSON.stringify(input) },
  });
}

export function deleteSavedList(
  config: StorefrontConfig,
  tenantSlug: string,
  token: string,
  listId: string,
): Promise<{ deleted: true }> {
  return request(config, `/store/saved-lists/${listId}`, {
    tenantSlug,
    token,
    init: { method: 'DELETE' },
  });
}

export function addSavedListItem(
  config: StorefrontConfig,
  tenantSlug: string,
  token: string,
  listId: string,
  input: { branchProductId: string; quantity: string },
): Promise<{ id: string }> {
  return request(config, `/store/saved-lists/${listId}/items`, {
    tenantSlug,
    token,
    init: { method: 'POST', body: JSON.stringify(input) },
  });
}

export function deleteSavedListItem(
  config: StorefrontConfig,
  tenantSlug: string,
  token: string,
  listId: string,
  itemId: string,
): Promise<{ deleted: true }> {
  return request(config, `/store/saved-lists/${listId}/items/${itemId}`, {
    tenantSlug,
    token,
    init: { method: 'DELETE' },
  });
}

export function addSavedListToCart(
  config: StorefrontConfig,
  tenantSlug: string,
  token: string,
  listId: string,
): Promise<{
  cart: Cart;
  addedCount: number;
  skipped: Array<{ branchProductId: string; reason: string }>;
}> {
  return request<{
    cart: Cart;
    addedCount: number;
    skipped: Array<{ branchProductId: string; reason: string }>;
  }>(config, `/store/saved-lists/${listId}/add-to-cart`, {
    tenantSlug,
    token,
    init: { method: 'POST' },
  }).then((raw) => ({ ...raw, cart: normalizeCart(raw.cart) }));
}

export function fetchNotifications(
  config: StorefrontConfig,
  tenantSlug: string,
  token: string,
  unreadOnly = false,
): Promise<{ items: CustomerNotification[]; unreadCount: number }> {
  return request<{ items: CustomerNotification[]; unreadCount: number }>(
    config,
    `/store/notifications${unreadOnly ? '?unreadOnly=true&limit=50' : '?limit=50'}`,
    { tenantSlug, token },
  );
}

export function markNotificationRead(
  config: StorefrontConfig,
  tenantSlug: string,
  token: string,
  notificationId: string,
): Promise<{ id: string; readAt: string }> {
  return request(config, `/store/notifications/${notificationId}/read`, {
    tenantSlug,
    token,
    init: { method: 'POST' },
  });
}

export function markAllNotificationsRead(
  config: StorefrontConfig,
  tenantSlug: string,
  token: string,
): Promise<{ updatedCount: number }> {
  return request(config, '/store/notifications/read-all', {
    tenantSlug,
    token,
    init: { method: 'POST' },
  });
}

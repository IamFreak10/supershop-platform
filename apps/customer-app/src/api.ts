import { parseDecimalMajorToMinor } from './helpers';
import type {
  AppConfig,
  AuthUser,
  Cart,
  CustomerNotification,
  Order,
  OrderDetail,
  Product,
  ProductImage,
  PublicCategory,
  Quote,
  SavedList,
} from './types';

type RawApiProduct = Omit<Product, 'sellingPrice' | 'compareAtPrice'> & {
  sellingPrice: number | string;
  compareAtPrice: number | string | null;
  images?: ProductImage[];
};

type CatalogResponse = {
  branch: { id: string; name: string; code: string };
  items: Product[];
};

type RawCatalogResponse = {
  branch: { id: string; name: string; code: string };
  items: RawApiProduct[];
};

const jsonHeaders = { 'Content-Type': 'application/json' };

export function getAppConfig(): AppConfig {
  const env = process.env;
  return {
    apiBaseUrl: env.EXPO_PUBLIC_API_URL,
    tenantSlug: env.EXPO_PUBLIC_TENANT_SLUG,
    branchId: env.EXPO_PUBLIC_BRANCH_ID,
    accessToken: env.EXPO_PUBLIC_ACCESS_TOKEN,
  };
}

/** Public catalog browsing only needs API URL, tenant slug, and branch ID (guest browse). */
export function isPublicApiConfigured(config: AppConfig): boolean {
  return Boolean(config.apiBaseUrl && config.tenantSlug && config.branchId);
}

export function isApiConfigured(config: AppConfig, sessionToken?: string | null): boolean {
  return Boolean(isPublicApiConfigured(config) && (sessionToken ?? config.accessToken));
}

function getBaseUrl(config: AppConfig): string {
  if (!config.apiBaseUrl) {
    throw new Error('The customer API is not configured. Running in demo mode.');
  }
  return config.apiBaseUrl.replace(/\/$/, '');
}

async function publicRequest<T>(
  config: AppConfig,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${getBaseUrl(config)}${path}`, {
    ...init,
    headers: {
      ...jsonHeaders,
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? `Request failed with status ${response.status}.`);
  }
  return (await response.json()) as T;
}

async function authRequest<T>(
  config: AppConfig,
  path: string,
  init: RequestInit = {},
  tokenOverride?: string | null,
): Promise<T> {
  const token = tokenOverride ?? config.accessToken;
  if (!config.apiBaseUrl || !config.tenantSlug || !token) {
    throw new Error('Please sign in to continue.');
  }
  const response = await fetch(`${getBaseUrl(config)}${path}`, {
    ...init,
    headers: {
      ...jsonHeaders,
      Authorization: `Bearer ${token}`,
      'x-tenant-slug': config.tenantSlug,
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? `Request failed with status ${response.status}.`);
  }
  return (await response.json()) as T;
}

export async function fetchCategories(config: AppConfig): Promise<PublicCategory[]> {
  if (!config.tenantSlug) return [];
  const res = await publicRequest<{ items: PublicCategory[] }>(
    config,
    `/stores/${encodeURIComponent(config.tenantSlug)}/categories`,
  );
  return res.items;
}

export async function fetchCatalog(config: AppConfig): Promise<CatalogResponse> {
  if (!config.branchId || !config.tenantSlug) throw new Error('Store configuration is incomplete.');
  const raw = await publicRequest<RawCatalogResponse>(
    config,
    `/stores/${encodeURIComponent(config.tenantSlug)}/branches/${config.branchId}/catalog?limit=50`,
  );
  return {
    branch: raw.branch,
    items: raw.items.map((item) => ({
      ...item,
      sellingPrice: parseDecimalMajorToMinor(item.sellingPrice),
      compareAtPrice:
        item.compareAtPrice !== null && item.compareAtPrice !== undefined
          ? parseDecimalMajorToMinor(item.compareAtPrice)
          : null,
    })),
  };
}

export function sendOtp(
  config: AppConfig,
  phone: string,
): Promise<{ sent: true; expiresAt: string; devCode?: string }> {
  return publicRequest(config, '/auth/send-otp', {
    method: 'POST',
    body: JSON.stringify({ phone }),
  });
}

export function verifyOtp(
  config: AppConfig,
  input: { phone: string; code: string; displayName?: string },
): Promise<{ user: AuthUser; accessToken: string; refreshToken: string; expiresAt: string }> {
  return publicRequest(config, '/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function loginWithPassword(
  config: AppConfig,
  input: { email: string; password: string },
): Promise<{ user: AuthUser; accessToken: string; refreshToken: string; expiresAt: string }> {
  return publicRequest(config, '/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function logoutSession(config: AppConfig, token: string): Promise<{ ok: true }> {
  return authRequest(config, '/auth/logout', { method: 'POST' }, token);
}

function normalizeCart(raw: Cart): Cart {
  return {
    ...raw,
    items: raw.items.map((item) => ({ ...item, quantity: Number(item.quantity) })),
  };
}

export async function fetchCart(config: AppConfig, token?: string | null): Promise<Cart> {
  if (!config.branchId) throw new Error('Branch configuration is incomplete.');
  const raw = await authRequest<Cart>(config, `/store/cart?branchId=${config.branchId}`, {}, token);
  return normalizeCart(raw);
}

export async function addCartItem(
  config: AppConfig,
  input: { branchId: string; branchProductId: string; quantity: number; expectedVersion?: number },
  token?: string | null,
): Promise<Cart> {
  const raw = await authRequest<Cart>(
    config,
    '/store/cart/items',
    {
      method: 'POST',
      body: JSON.stringify({ ...input, quantity: String(input.quantity) }),
    },
    token,
  );
  return normalizeCart(raw);
}

export async function updateCartItem(
  config: AppConfig,
  itemId: string,
  input: { quantity: number; expectedVersion: number },
  token?: string | null,
): Promise<Cart> {
  const raw = await authRequest<Cart>(
    config,
    `/store/cart/items/${itemId}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        quantity: String(input.quantity),
        expectedVersion: input.expectedVersion,
      }),
    },
    token,
  );
  return normalizeCart(raw);
}

export async function removeCartItem(
  config: AppConfig,
  itemId: string,
  expectedVersion: number,
  token?: string | null,
): Promise<Cart> {
  const raw = await authRequest<Cart>(
    config,
    `/store/cart/items/${itemId}?expectedVersion=${expectedVersion}`,
    { method: 'DELETE' },
    token,
  );
  return normalizeCart(raw);
}

export function fetchCheckoutQuote(
  config: AppConfig,
  input: {
    cartId: string;
    expectedVersion: number;
    fulfillmentMethod: 'delivery' | 'pickup';
    pickupBranchId?: string;
  },
  token?: string | null,
): Promise<Quote> {
  return authRequest<Quote>(
    config,
    '/store/checkout/quote',
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
    token,
  );
}

export function submitCheckout(
  config: AppConfig,
  input: {
    cartId: string;
    expectedVersion: number;
    fulfillmentMethod: 'delivery' | 'pickup';
    paymentMethod: 'cod' | 'pay_at_pickup' | 'sslcommerz_sandbox';
    pickupBranchId?: string;
    notes?: string;
  },
  idempotencyKey: string,
  token?: string | null,
): Promise<{ order: Order }> {
  return authRequest<{ order: Order }>(
    config,
    '/store/checkout',
    {
      method: 'POST',
      headers: { 'idempotency-key': idempotencyKey },
      body: JSON.stringify(input),
    },
    token,
  );
}

export function fetchPaymentMethods(
  config: AppConfig,
  token?: string | null,
): Promise<{ methods: string[]; sslcommerzSandboxEnabled: boolean }> {
  return authRequest(config, '/store/payment-methods', {}, token);
}

export function startSslcommerzPayment(
  config: AppConfig,
  orderId: string,
  token?: string | null,
): Promise<{ orderId: string; transactionId: string; paymentUrl: string }> {
  return authRequest(
    config,
    `/store/orders/${orderId}/sslcommerz-session`,
    { method: 'POST' },
    token,
  );
}

export async function fetchOrders(config: AppConfig, token?: string | null): Promise<Order[]> {
  const response = await authRequest<{ items: Order[] }>(
    config,
    '/store/orders?limit=50',
    {},
    token,
  );
  return response.items;
}

export function fetchOrderDetail(
  config: AppConfig,
  orderId: string,
  token?: string | null,
): Promise<OrderDetail> {
  return authRequest<OrderDetail>(config, `/store/orders/${orderId}`, {}, token);
}

export function reorderOrder(
  config: AppConfig,
  orderId: string,
  token?: string | null,
): Promise<{
  orderId: string;
  cart: Cart;
  addedCount: number;
  skipped: Array<{ branchProductId: string; reason: string }>;
}> {
  return authRequest<{
    orderId: string;
    cart: Cart;
    addedCount: number;
    skipped: Array<{ branchProductId: string; reason: string }>;
  }>(config, `/store/orders/${orderId}/reorder`, { method: 'POST' }, token).then((raw) => ({
    ...raw,
    cart: normalizeCart(raw.cart),
  }));
}

export function fetchSavedLists(config: AppConfig, token?: string | null): Promise<SavedList[]> {
  return authRequest<{ items: SavedList[] }>(config, '/store/saved-lists', {}, token).then(
    (result) => result.items,
  );
}

export function createSavedList(
  config: AppConfig,
  input: { branchId: string; name: string },
  token?: string | null,
): Promise<SavedList> {
  return authRequest<SavedList>(
    config,
    '/store/saved-lists',
    { method: 'POST', body: JSON.stringify(input) },
    token,
  );
}

export function deleteSavedList(
  config: AppConfig,
  listId: string,
  token?: string | null,
): Promise<{ deleted: true }> {
  return authRequest(config, `/store/saved-lists/${listId}`, { method: 'DELETE' }, token);
}

export function addSavedListItem(
  config: AppConfig,
  listId: string,
  input: { branchProductId: string; quantity: string },
  token?: string | null,
): Promise<{ id: string }> {
  return authRequest(
    config,
    `/store/saved-lists/${listId}/items`,
    { method: 'POST', body: JSON.stringify(input) },
    token,
  );
}

export function deleteSavedListItem(
  config: AppConfig,
  listId: string,
  itemId: string,
  token?: string | null,
): Promise<{ deleted: true }> {
  return authRequest(
    config,
    `/store/saved-lists/${listId}/items/${itemId}`,
    { method: 'DELETE' },
    token,
  );
}

export function addSavedListToCart(
  config: AppConfig,
  listId: string,
  token?: string | null,
): Promise<{
  cart: Cart;
  addedCount: number;
  skipped: Array<{ branchProductId: string; reason: string }>;
}> {
  return authRequest<{
    cart: Cart;
    addedCount: number;
    skipped: Array<{ branchProductId: string; reason: string }>;
  }>(config, `/store/saved-lists/${listId}/add-to-cart`, { method: 'POST' }, token).then((raw) => ({
    ...raw,
    cart: normalizeCart(raw.cart),
  }));
}

export function fetchNotifications(
  config: AppConfig,
  unreadOnly = false,
  token?: string | null,
): Promise<{ items: CustomerNotification[]; unreadCount: number }> {
  const qs = unreadOnly ? '?unreadOnly=true&limit=50' : '?limit=50';
  return authRequest<{ items: CustomerNotification[]; unreadCount: number }>(
    config,
    `/store/notifications${qs}`,
    {},
    token,
  );
}

export function markNotificationRead(
  config: AppConfig,
  notificationId: string,
  token?: string | null,
): Promise<{ id: string; readAt: string }> {
  return authRequest<{ id: string; readAt: string }>(
    config,
    `/store/notifications/${notificationId}/read`,
    { method: 'POST' },
    token,
  );
}

export function markAllNotificationsRead(
  config: AppConfig,
  token?: string | null,
): Promise<{ updatedCount: number }> {
  return authRequest<{ updatedCount: number }>(
    config,
    '/store/notifications/read-all',
    { method: 'POST' },
    token,
  );
}

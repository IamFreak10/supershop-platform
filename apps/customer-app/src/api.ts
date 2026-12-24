import type { AppConfig, Cart, Order, Product, Quote } from './types';

type CatalogResponse = { branch: { id: string; name: string; code: string }; items: Product[] };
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

export function isApiConfigured(config: AppConfig): boolean {
  return Boolean(config.apiBaseUrl && config.tenantSlug && config.branchId && config.accessToken);
}

async function request<T>(config: AppConfig, path: string, init: RequestInit = {}): Promise<T> {
  if (!config.apiBaseUrl || !config.tenantSlug || !config.accessToken)
    throw new Error('The customer API is not configured. Running in demo mode.');
  const response = await fetch(`${config.apiBaseUrl.replace(/\/$/, '')}${path}`, {
    ...init,
    headers: {
      ...jsonHeaders,
      Authorization: `Bearer ${config.accessToken}`,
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

export function fetchCatalog(config: AppConfig): Promise<CatalogResponse> {
  if (!config.branchId || !config.tenantSlug) throw new Error('Store configuration is incomplete.');
  return request<CatalogResponse>(
    config,
    `/stores/${encodeURIComponent(config.tenantSlug)}/branches/${config.branchId}/catalog?limit=50`,
  );
}
export function fetchCart(config: AppConfig): Promise<Cart> {
  if (!config.branchId) throw new Error('Branch configuration is incomplete.');
  return request<Cart>(config, `/store/cart?branchId=${config.branchId}`);
}
export function addCartItem(
  config: AppConfig,
  input: { branchId: string; branchProductId: string; quantity: number; expectedVersion?: number },
): Promise<Cart> {
  return request<Cart>(config, '/store/cart/items', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
export function updateCartItem(
  config: AppConfig,
  itemId: string,
  input: { quantity: number; expectedVersion: number },
): Promise<Cart> {
  return request<Cart>(config, `/store/cart/items/${itemId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}
export function removeCartItem(
  config: AppConfig,
  itemId: string,
  expectedVersion: number,
): Promise<Cart> {
  return request<Cart>(config, `/store/cart/items/${itemId}?expectedVersion=${expectedVersion}`, {
    method: 'DELETE',
  });
}
export function submitCheckout(
  config: AppConfig,
  input: {
    cartId: string;
    expectedVersion: number;
    fulfillmentMethod: 'delivery' | 'pickup';
    paymentMethod: 'cod' | 'pay_at_pickup';
    pickupBranchId?: string;
  },
): Promise<{ order: Order }> {
  return request<{ order: Order }>(config, '/store/checkout', {
    method: 'POST',
    headers: { 'idempotency-key': `mobile-${Date.now()}-${Math.random().toString(36).slice(2)}` },
    body: JSON.stringify(input),
  });
}
export async function fetchOrders(config: AppConfig): Promise<Order[]> {
  const response = await request<{ items: Order[] }>(config, '/store/orders?limit=20');
  return response.items;
}

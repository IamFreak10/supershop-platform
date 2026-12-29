export type MerchantConfig = {
  apiBaseUrl?: string;
  tenantSlug?: string;
  branchId?: string;
  accessToken?: string;
};

export type MerchantOrder = {
  id: string;
  orderNumber: string;
  status: string;
  fulfillmentMethod: 'delivery' | 'pickup';
  paymentStatus: string;
  totalMinor: number;
  currency: string;
  createdAt: string;
};

export function getMerchantConfig(): MerchantConfig {
  return {
    apiBaseUrl: process.env.EXPO_PUBLIC_API_URL,
    tenantSlug: process.env.EXPO_PUBLIC_TENANT_SLUG,
    branchId: process.env.EXPO_PUBLIC_BRANCH_ID,
    accessToken: process.env.EXPO_PUBLIC_ACCESS_TOKEN,
  };
}

export function isMerchantApiConfigured(config: MerchantConfig): boolean {
  return Boolean(config.apiBaseUrl && config.tenantSlug && config.branchId && config.accessToken);
}

async function request<T>(
  config: MerchantConfig,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  if (!config.apiBaseUrl || !config.tenantSlug || !config.accessToken) {
    throw new Error('Merchant API configuration is incomplete.');
  }
  const response = await fetch(`${config.apiBaseUrl.replace(/\/$/, '')}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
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

export async function fetchOrders(config: MerchantConfig): Promise<MerchantOrder[]> {
  if (!config.branchId) throw new Error('Merchant branch configuration is incomplete.');
  const response = await request<{ items: MerchantOrder[] }>(
    config,
    `/merchant/branches/${config.branchId}/orders?limit=50`,
  );
  return response.items;
}

export function transitionOrder(
  config: MerchantConfig,
  branchId: string,
  orderId: string,
  status: string,
  options?: { handoverCode?: string; reason?: string },
): Promise<{ orderId: string; status: string; handoverCode?: string }> {
  return request(config, `/merchant/branches/${branchId}/orders/${orderId}/transition`, {
    method: 'POST',
    body: JSON.stringify({
      status,
      ...(options?.handoverCode ? { handoverCode: options.handoverCode } : {}),
      ...(options?.reason ? { reason: options.reason } : {}),
    }),
  });
}

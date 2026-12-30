/**
 * Converts a major-unit decimal price (e.g. "450.00" or "99.5") into exact integer minor units
 * (e.g. 45000, 9950) without floating-point arithmetic.
 */
export function parseDecimalMajorToMinor(value: number | string): number {
  const raw = typeof value === 'number' ? value.toString() : value.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    return 0;
  }
  const [whole = '0', frac = ''] = raw.split('.');
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return Number.isSafeInteger(minor) && minor >= 0 ? minor : 0;
}

export function formatMoney(minor: number | string, currency = 'BDT'): string {
  const amount = Number(minor);
  const safeMinor = Number.isFinite(amount) ? amount : 0;
  return `${currency} ${(safeMinor / 100).toLocaleString('en-BD', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function getDiscountPercent(
  sellingPriceMinor: number | string,
  compareAtPriceMinor: number | string | null,
): number | null {
  const sell = Number(sellingPriceMinor);
  const compare = compareAtPriceMinor ? Number(compareAtPriceMinor) : 0;
  if (!compare || compare <= sell) return null;
  return Math.round(((compare - sell) / compare) * 100);
}

export function createIdempotencyKey(prefix = 'mobile'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function formatStatusLabel(status: string): string {
  switch (status) {
    case 'pending':
      return 'Pending';
    case 'confirmed':
      return 'Confirmed';
    case 'processing':
      return 'Preparing';
    case 'ready_for_pickup':
      return 'Ready for pickup';
    case 'dispatched':
      return 'Out for delivery';
    case 'completed':
      return 'Completed';
    case 'cancelled':
      return 'Cancelled';
    default:
      return status.replace(/_/g, ' ');
  }
}

export function formatPaymentLabel(
  paymentStatus: string,
  paymentMethod: string,
  fulfillmentMethod: string,
): string {
  if (paymentStatus === 'paid') return 'Paid';
  if (paymentStatus === 'refunded') return 'Refunded';
  if (paymentMethod === 'sslcommerz_sandbox') return 'SSLCommerz sandbox · unpaid';
  if (paymentMethod === 'pay_at_pickup' || fulfillmentMethod === 'pickup') {
    return 'Pay at pickup';
  }
  return 'Cash on delivery';
}

export function formatRelativeTime(iso: string, nowMs = Date.now()): string {
  const createdMs = new Date(iso).getTime();
  if (!Number.isFinite(createdMs)) return '';
  const diffMin = Math.max(0, Math.floor((nowMs - createdMs) / 60_000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(iso).toLocaleDateString();
}

export function isActiveOrderStatus(status: string): boolean {
  return status !== 'completed' && status !== 'cancelled';
}

export type DayBucket = 'Today' | 'Yesterday' | 'Earlier';

export function getDayBucket(iso: string, nowMs = Date.now()): DayBucket {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return 'Earlier';
  const now = new Date(nowMs);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86_400_000;
  const target = date.getTime();
  if (target >= startOfToday) return 'Today';
  if (target >= startOfYesterday) return 'Yesterday';
  return 'Earlier';
}

export function groupByDayBucket<T extends { createdAt: string }>(
  items: readonly T[],
  nowMs = Date.now(),
): Array<{ label: DayBucket; items: T[] }> {
  const buckets: Record<DayBucket, T[]> = { Today: [], Yesterday: [], Earlier: [] };
  for (const item of items) {
    buckets[getDayBucket(item.createdAt, nowMs)].push(item);
  }
  return (['Today', 'Yesterday', 'Earlier'] as const)
    .filter((label) => buckets[label].length > 0)
    .map((label) => ({ label, items: buckets[label] }));
}

export function formatUnitPriceLabel(
  minor: number,
  currency: string,
  unitLabel: string | null,
  variantName: string | null,
): string {
  const descriptor = variantName ?? unitLabel;
  return descriptor
    ? `${formatMoney(minor, currency)} / ${descriptor}`
    : formatMoney(minor, currency);
}

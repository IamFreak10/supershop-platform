export function formatMoneyMinor(minor: number, currency = 'BDT'): string {
  const major = (minor / 100).toFixed(2);
  return `${currency} ${major}`;
}

export function formatMoneyDecimal(value: string | number, currency = 'BDT'): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return `${currency} 0.00`;
  return `${currency} ${num.toFixed(2)}`;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

export function formatOrderStatus(status: string): string {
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
      return status;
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
  const diffMs = Math.max(0, nowMs - new Date(iso).getTime());
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function generateIdempotencyKey(prefix = 'admin'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}

export function hasPermission(permissions: readonly string[], key: string): boolean {
  return permissions.includes(key);
}

export function getNextOrderActions(
  status: string,
  fulfillmentMethod: 'delivery' | 'pickup',
): Array<{
  target:
    'confirmed' | 'processing' | 'ready_for_pickup' | 'dispatched' | 'completed' | 'cancelled';
  label: string;
  permission: string;
  destructive?: boolean;
  requiresHandoverCode?: boolean;
}> {
  if (status === 'pending') {
    return [
      { target: 'confirmed', label: 'Confirm order', permission: 'order.accept' },
      {
        target: 'cancelled',
        label: 'Reject / Cancel',
        permission: 'order.reject',
        destructive: true,
      },
    ];
  }
  if (status === 'confirmed') {
    return [
      { target: 'processing', label: 'Start picking', permission: 'order.pick' },
      {
        target: 'cancelled',
        label: 'Cancel order',
        permission: 'order.reject',
        destructive: true,
      },
    ];
  }
  if (status === 'processing') {
    return fulfillmentMethod === 'pickup'
      ? [{ target: 'ready_for_pickup', label: 'Mark ready for pickup', permission: 'order.pack' }]
      : [{ target: 'dispatched', label: 'Dispatch order', permission: 'order.dispatch' }];
  }
  if (status === 'ready_for_pickup') {
    return [
      {
        target: 'completed',
        label: 'Complete handover',
        permission: 'order.complete',
        requiresHandoverCode: true,
      },
    ];
  }
  if (status === 'dispatched') {
    return [{ target: 'completed', label: 'Mark delivered', permission: 'order.complete' }];
  }
  return [];
}

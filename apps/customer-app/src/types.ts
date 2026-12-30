import type { ImageSourcePropType } from 'react-native';

export type ProductImage = {
  id: string;
  variantId?: string | null;
  imageUrl: string;
  sortOrder?: number;
};

export type PublicCategory = {
  id?: string;
  slug: string;
  name: string;
};

export type Product = {
  branchProductId: string;
  productId: string;
  name: string;
  description: string | null;
  brand: string | null;
  category?: string | null;
  categories?: Array<{ slug: string; name: string }>;
  imageUrl: string | null;
  images?: ProductImage[];
  localImage?: ImageSourcePropType;
  localImages?: ImageSourcePropType[];
  variantName: string | null;
  unitLabel: string | null;
  /** Integer minor units (e.g. 32000 = BDT 320.00). API responses are normalized on load. */
  sellingPrice: number;
  /** Integer minor units or null. */
  compareAtPrice: number | null;
};

export type CartItem = { id: string; branchProductId: string; quantity: number };
export type Cart = { id: string | null; branchId: string; version: number; items: CartItem[] };

export type Quote = {
  cartId: string;
  branchId: string;
  cartVersion: number;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  deliveryFeeMinor: number;
  totalMinor: number;
  currency: string;
};

export type Order = {
  id: string;
  orderNumber: string;
  branchId?: string;
  status: string;
  paymentStatus: string;
  fulfillmentMethod: string;
  paymentMethod: 'cod' | 'pay_at_pickup' | 'sslcommerz_sandbox' | string;
  subtotalMinor?: number;
  discountMinor?: number;
  taxMinor?: number;
  deliveryFeeMinor?: number;
  totalMinor: number;
  currency: string;
  notes?: string | null;
  handoverReady?: boolean;
  handoverCodeExpiresAt?: string | null;
  createdAt: string;
  updatedAt?: string;
};

export type OrderItemSnapshot = {
  id: string;
  branchProductId: string;
  productName: string;
  variantName: string | null;
  sku: string | null;
  quantity: string | number;
  unitPriceMinor: number;
  discountMinor: number;
  taxMinor: number;
  lineTotalMinor: number;
};

export type OrderStatusHistoryItem = {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  reason: string | null;
  createdAt: string;
};

export type OrderBranchSummary = {
  id: string;
  name: string;
  code: string;
  address: string;
};

export type OrderDetail = {
  order: Order;
  branch: OrderBranchSummary | null;
  items: OrderItemSnapshot[];
  history: OrderStatusHistoryItem[];
};

export type CustomerNotification = {
  id: string;
  orderId: string | null;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
};

export type AuthUser = {
  id: string;
  email: string | null;
  phone: string | null;
  displayName: string;
};

export type AppConfig = {
  apiBaseUrl?: string;
  tenantSlug?: string;
  branchId?: string;
  accessToken?: string;
};

export type SavedListItem = {
  id: string;
  savedListId: string;
  branchProductId: string;
  quantity: string | number;
};

export type SavedList = {
  id: string;
  branchId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  items: SavedListItem[];
};

export type Product = {
  branchProductId: string;
  productId: string;
  name: string;
  description: string | null;
  brand: string | null;
  imageUrl: string | null;
  variantName: string | null;
  unitLabel: string | null;
  sellingPrice: number | string;
  compareAtPrice: number | string | null;
};

export type CartItem = { id: string; branchProductId: string; quantity: number };
export type Cart = { id: string | null; branchId: string; version: number; items: CartItem[] };
export type Quote = {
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
  status: string;
  paymentStatus: string;
  fulfillmentMethod: string;
  paymentMethod: string;
  totalMinor: number;
  currency: string;
  createdAt: string;
};
export type AppConfig = {
  apiBaseUrl?: string;
  tenantSlug?: string;
  branchId?: string;
  accessToken?: string;
};

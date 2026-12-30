import type {
  BranchInfo,
  CustomerNotification,
  Order,
  OrderDetail,
  Product,
  StoreInfo,
} from './types';

export const DEMO_STORE: StoreInfo = {
  id: 'demo-store',
  name: 'SuperShop',
  slug: 'demo-store',
  logoUrl: '/brand/supershop-logo.svg',
  primaryColor: '#0F6A56',
  secondaryColor: '#8A5300',
  timezone: 'Asia/Dhaka',
};

export const DEMO_BRANCHES: BranchInfo[] = [
  {
    id: 'demo-branch',
    name: 'Demo branch',
    code: 'DEMO-01',
    address: 'Preview storefront — set NEXT_PUBLIC_API_URL to connect live inventory.',
  },
];

export const DEMO_CATEGORIES = ['All', 'Fresh', 'Dairy & Eggs', 'Pantry', 'Beverages'] as const;

export const DEMO_PRODUCTS: Product[] = [
  {
    branchProductId: 'demo-apples',
    productId: 'apples',
    name: 'Red Gala Apples',
    description: 'Crisp, naturally sweet apples selected daily for everyday snacking.',
    brand: 'SuperFresh',
    category: 'Fresh',
    categories: [{ slug: 'fresh', name: 'Fresh' }],
    imageUrl: '/products/apples.jpg',
    images: [
      { id: 'demo-apples-1', imageUrl: '/products/apples.jpg', sortOrder: 0 },
      { id: 'demo-apples-2', imageUrl: '/products/apples-2.jpg', sortOrder: 1 },
    ],
    variantName: '1 kg',
    unitLabel: 'kg',
    sellingPriceMinor: 32000,
    compareAtPriceMinor: 38000,
  },
  {
    branchProductId: 'demo-milk',
    productId: 'milk',
    name: 'Whole Farm Milk',
    description: 'Chilled pasteurized whole milk bottled fresh from local dairy farms.',
    brand: 'DairyCo',
    category: 'Dairy & Eggs',
    categories: [{ slug: 'dairy-and-eggs', name: 'Dairy & Eggs' }],
    imageUrl: '/products/milk.jpg',
    images: [
      { id: 'demo-milk-1', imageUrl: '/products/milk.jpg', sortOrder: 0 },
      { id: 'demo-milk-2', imageUrl: '/products/milk-2.jpg', sortOrder: 1 },
    ],
    variantName: '1 litre',
    unitLabel: 'L',
    sellingPriceMinor: 11000,
    compareAtPriceMinor: null,
  },
  {
    branchProductId: 'demo-rice',
    productId: 'rice',
    name: 'Aromatic Basmati Rice',
    description: 'Aged long-grain aromatic rice with fluffy texture for everyday meals.',
    brand: 'Harvest',
    category: 'Pantry',
    categories: [{ slug: 'pantry', name: 'Pantry' }],
    imageUrl: '/products/rice.jpg',
    images: [
      { id: 'demo-rice-1', imageUrl: '/products/rice.jpg', sortOrder: 0 },
      { id: 'demo-rice-2', imageUrl: '/products/rice-2.jpg', sortOrder: 1 },
    ],
    variantName: '5 kg',
    unitLabel: 'kg',
    sellingPriceMinor: 76000,
    compareAtPriceMinor: 82000,
  },
  {
    branchProductId: 'demo-eggs',
    productId: 'eggs',
    name: 'Brown Farm Eggs',
    description: 'Fresh grade-A brown eggs packed in recyclable pulp cartons.',
    brand: 'GreenNest',
    category: 'Dairy & Eggs',
    categories: [{ slug: 'dairy-and-eggs', name: 'Dairy & Eggs' }],
    imageUrl: '/products/eggs.jpg',
    images: [
      { id: 'demo-eggs-1', imageUrl: '/products/eggs.jpg', sortOrder: 0 },
      { id: 'demo-eggs-2', imageUrl: '/products/eggs-2.jpg', sortOrder: 1 },
    ],
    variantName: '6 pcs',
    unitLabel: 'pack',
    sellingPriceMinor: 9500,
    compareAtPriceMinor: 10800,
  },
  {
    branchProductId: 'demo-oil',
    productId: 'oil',
    name: 'Pure Cooking Oil',
    description: 'Cold-filtered golden cooking oil bottled cleanly for daily kitchen use.',
    brand: 'PantryPure',
    category: 'Pantry',
    categories: [{ slug: 'pantry', name: 'Pantry' }],
    imageUrl: '/products/oil.jpg',
    images: [
      { id: 'demo-oil-1', imageUrl: '/products/oil.jpg', sortOrder: 0 },
      { id: 'demo-oil-2', imageUrl: '/products/oil-2.jpg', sortOrder: 1 },
    ],
    variantName: '1 litre',
    unitLabel: 'L',
    sellingPriceMinor: 21500,
    compareAtPriceMinor: null,
  },
  {
    branchProductId: 'demo-coffee',
    productId: 'coffee',
    name: 'Medium Roast Coffee',
    description: 'Balanced whole-bean coffee roasted in small batches with cocoa notes.',
    brand: 'Bean House',
    category: 'Beverages',
    categories: [{ slug: 'beverages', name: 'Beverages' }],
    imageUrl: '/products/coffee.jpg',
    images: [
      { id: 'demo-coffee-1', imageUrl: '/products/coffee.jpg', sortOrder: 0 },
      { id: 'demo-coffee-2', imageUrl: '/products/coffee-2.jpg', sortOrder: 1 },
    ],
    variantName: '250 g',
    unitLabel: 'g',
    sellingPriceMinor: 45000,
    compareAtPriceMinor: 49500,
  },
];

export function createInitialDemoState(): {
  orders: Order[];
  orderDetails: Record<string, OrderDetail>;
  notifications: CustomerNotification[];
} {
  const now = Date.now();
  const order: Order = {
    id: 'demo-order-prev',
    orderNumber: 'SS-1039',
    branchId: 'demo-branch',
    status: 'ready_for_pickup',
    paymentStatus: 'unpaid',
    fulfillmentMethod: 'pickup',
    paymentMethod: 'pay_at_pickup',
    subtotalMinor: 53000,
    discountMinor: 0,
    taxMinor: 0,
    deliveryFeeMinor: 0,
    totalMinor: 53000,
    currency: 'BDT',
    handoverReady: true,
    handoverCodeExpiresAt: new Date(now + 18 * 60_000).toISOString(),
    createdAt: new Date(now - 42 * 60_000).toISOString(),
  };

  const detail: OrderDetail = {
    order,
    branch: DEMO_BRANCHES[0] ?? null,
    items: [
      {
        id: 'demo-oi-1',
        branchProductId: 'demo-apples',
        productName: 'Red Gala Apples',
        variantName: '1 kg',
        sku: 'DEMO-APP-1KG',
        quantity: 1,
        unitPriceMinor: 32000,
        discountMinor: 0,
        taxMinor: 0,
        lineTotalMinor: 32000,
      },
      {
        id: 'demo-oi-2',
        branchProductId: 'demo-milk',
        productName: 'Whole Farm Milk',
        variantName: '1 litre',
        sku: 'DEMO-MILK-1L',
        quantity: 1,
        unitPriceMinor: 11000,
        discountMinor: 0,
        taxMinor: 0,
        lineTotalMinor: 11000,
      },
      {
        id: 'demo-oi-3',
        branchProductId: 'demo-eggs',
        productName: 'Brown Farm Eggs',
        variantName: '6 pcs',
        sku: 'DEMO-EGG-6',
        quantity: 1,
        unitPriceMinor: 10000,
        discountMinor: 0,
        taxMinor: 0,
        lineTotalMinor: 10000,
      },
    ],
    history: [
      {
        id: 'demo-h-1',
        fromStatus: null,
        toStatus: 'pending',
        reason: 'Order placed by customer',
        createdAt: new Date(now - 42 * 60_000).toISOString(),
      },
      {
        id: 'demo-h-2',
        fromStatus: 'pending',
        toStatus: 'confirmed',
        reason: 'Accepted by branch staff',
        createdAt: new Date(now - 34 * 60_000).toISOString(),
      },
      {
        id: 'demo-h-3',
        fromStatus: 'confirmed',
        toStatus: 'processing',
        reason: 'Items being picked and packed',
        createdAt: new Date(now - 24 * 60_000).toISOString(),
      },
      {
        id: 'demo-h-4',
        fromStatus: 'processing',
        toStatus: 'ready_for_pickup',
        reason: 'Packed at pickup counter',
        createdAt: new Date(now - 12 * 60_000).toISOString(),
      },
    ],
  };

  const notifications: CustomerNotification[] = [
    {
      id: 'demo-notif-1',
      orderId: 'demo-order-prev',
      type: 'order.ready_for_pickup',
      title: 'Order #SS-1039 ready for pickup',
      body: 'Your order is packed and ready. Confirm with your handover code at the branch.',
      data: { orderId: 'demo-order-prev', orderNumber: 'SS-1039', status: 'ready_for_pickup' },
      readAt: null,
      createdAt: new Date(now - 12 * 60_000).toISOString(),
    },
    {
      id: 'demo-notif-2',
      orderId: 'demo-order-prev',
      type: 'order.confirmed',
      title: 'Order #SS-1039 confirmed',
      body: 'The store accepted your order and started preparing it.',
      data: { orderId: 'demo-order-prev', orderNumber: 'SS-1039', status: 'confirmed' },
      readAt: new Date(now - 30 * 60_000).toISOString(),
      createdAt: new Date(now - 34 * 60_000).toISOString(),
    },
  ];

  return {
    orders: [order],
    orderDetails: { [order.id]: detail },
    notifications,
  };
}

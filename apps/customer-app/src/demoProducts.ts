import applesImg from '../assets/products/apples.jpg';
import applesDetailImg from '../assets/products/apples-2.jpg';
import coffeeImg from '../assets/products/coffee.jpg';
import coffeeDetailImg from '../assets/products/coffee-2.jpg';
import eggsImg from '../assets/products/eggs.jpg';
import eggsDetailImg from '../assets/products/eggs-2.jpg';
import milkImg from '../assets/products/milk.jpg';
import milkDetailImg from '../assets/products/milk-2.jpg';
import oilImg from '../assets/products/oil.jpg';
import oilDetailImg from '../assets/products/oil-2.jpg';
import riceImg from '../assets/products/rice.jpg';
import riceDetailImg from '../assets/products/rice-2.jpg';
import type { CustomerNotification, Order, OrderDetail, Product } from './types';

export const DEMO_CATEGORIES = ['All', 'Fresh', 'Dairy & Eggs', 'Pantry', 'Beverages'] as const;

export const demoProducts: Product[] = [
  {
    branchProductId: 'demo-apples',
    productId: 'apples',
    name: 'Red Gala Apples',
    description: 'Crisp, naturally sweet apples selected daily for everyday snacking.',
    brand: 'SuperFresh',
    category: 'Fresh',
    imageUrl: null,
    localImage: applesImg,
    localImages: [applesImg, applesDetailImg],
    variantName: '1 kg',
    unitLabel: 'kg',
    sellingPrice: 32000,
    compareAtPrice: 38000,
  },
  {
    branchProductId: 'demo-milk',
    productId: 'milk',
    name: 'Whole Farm Milk',
    description: 'Chilled pasteurized whole milk bottled fresh from local dairy farms.',
    brand: 'DairyCo',
    category: 'Dairy & Eggs',
    imageUrl: null,
    localImage: milkImg,
    localImages: [milkImg, milkDetailImg],
    variantName: '1 litre',
    unitLabel: 'L',
    sellingPrice: 11000,
    compareAtPrice: null,
  },
  {
    branchProductId: 'demo-rice',
    productId: 'rice',
    name: 'Aromatic Basmati Rice',
    description: 'Aged long-grain aromatic rice with fluffy texture for everyday meals.',
    brand: 'Harvest',
    category: 'Pantry',
    imageUrl: null,
    localImage: riceImg,
    localImages: [riceImg, riceDetailImg],
    variantName: '5 kg',
    unitLabel: 'kg',
    sellingPrice: 76000,
    compareAtPrice: 82000,
  },
  {
    branchProductId: 'demo-eggs',
    productId: 'eggs',
    name: 'Brown Farm Eggs',
    description: 'Fresh grade-A brown eggs packed in recyclable pulp cartons.',
    brand: 'GreenNest',
    category: 'Dairy & Eggs',
    imageUrl: null,
    localImage: eggsImg,
    localImages: [eggsImg, eggsDetailImg],
    variantName: '6 pcs',
    unitLabel: 'pack',
    sellingPrice: 9500,
    compareAtPrice: 10800,
  },
  {
    branchProductId: 'demo-oil',
    productId: 'oil',
    name: 'Pure Cooking Oil',
    description: 'Cold-filtered golden cooking oil bottled cleanly for daily kitchen use.',
    brand: 'PantryPure',
    category: 'Pantry',
    imageUrl: null,
    localImage: oilImg,
    localImages: [oilImg, oilDetailImg],
    variantName: '1 litre',
    unitLabel: 'L',
    sellingPrice: 21500,
    compareAtPrice: null,
  },
  {
    branchProductId: 'demo-coffee',
    productId: 'coffee',
    name: 'Medium Roast Coffee',
    description: 'Balanced whole-bean coffee roasted in small batches with cocoa notes.',
    brand: 'Bean House',
    category: 'Beverages',
    imageUrl: null,
    localImage: coffeeImg,
    localImages: [coffeeImg, coffeeDetailImg],
    variantName: '250 g',
    unitLabel: 'g',
    sellingPrice: 45000,
    compareAtPrice: 49500,
  },
];

export const demoInitialOrders: Order[] = [
  {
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
    handoverCodeExpiresAt: new Date(Date.now() + 18 * 60_000).toISOString(),
    createdAt: new Date(Date.now() - 42 * 60_000).toISOString(),
  },
];

export const demoInitialOrderDetails: Record<string, OrderDetail> = {
  'demo-order-prev': {
    order: demoInitialOrders[0]!,
    branch: {
      id: 'demo-branch',
      name: 'Demo branch',
      code: 'DEMO-01',
      address: 'Preview catalog — connect EXPO_PUBLIC_* variables for live orders.',
    },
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
        createdAt: new Date(Date.now() - 42 * 60_000).toISOString(),
      },
      {
        id: 'demo-h-2',
        fromStatus: 'pending',
        toStatus: 'confirmed',
        reason: 'Accepted by branch staff',
        createdAt: new Date(Date.now() - 34 * 60_000).toISOString(),
      },
      {
        id: 'demo-h-3',
        fromStatus: 'confirmed',
        toStatus: 'processing',
        reason: 'Items being picked and packed',
        createdAt: new Date(Date.now() - 24 * 60_000).toISOString(),
      },
      {
        id: 'demo-h-4',
        fromStatus: 'processing',
        toStatus: 'ready_for_pickup',
        reason: 'Packed at pickup counter',
        createdAt: new Date(Date.now() - 12 * 60_000).toISOString(),
      },
    ],
  },
};

export const demoInitialNotifications: CustomerNotification[] = [
  {
    id: 'demo-notif-1',
    orderId: 'demo-order-prev',
    type: 'order.ready_for_pickup',
    title: 'Order #SS-1039 ready for pickup',
    body: 'Your order is packed and ready. Confirm with your handover code at the branch.',
    data: { orderId: 'demo-order-prev', orderNumber: 'SS-1039', status: 'ready_for_pickup' },
    readAt: null,
    createdAt: new Date(Date.now() - 12 * 60_000).toISOString(),
  },
  {
    id: 'demo-notif-2',
    orderId: 'demo-order-prev',
    type: 'order.confirmed',
    title: 'Order #SS-1039 confirmed',
    body: 'The store accepted your order and started preparing it.',
    data: { orderId: 'demo-order-prev', orderNumber: 'SS-1039', status: 'confirmed' },
    readAt: new Date(Date.now() - 30 * 60_000).toISOString(),
    createdAt: new Date(Date.now() - 34 * 60_000).toISOString(),
  },
];

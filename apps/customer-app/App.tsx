import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  addCartItem,
  fetchCatalog,
  fetchCart,
  fetchOrders,
  getAppConfig,
  isApiConfigured,
  removeCartItem,
  submitCheckout,
  updateCartItem,
} from './src/api';
import type { AppConfig, Cart, Order, Product } from './src/types';

type Screen = 'home' | 'cart' | 'orders' | 'product' | 'checkout' | 'success';

const demoProducts: Product[] = [
  {
    branchProductId: 'demo-apples',
    productId: 'apples',
    name: 'Fresh Apples',
    description: 'Crisp, sweet apples selected for everyday snacking.',
    brand: 'SuperFresh',
    imageUrl: null,
    variantName: '1 kg',
    unitLabel: 'kg',
    sellingPrice: 320,
    compareAtPrice: 380,
  },
  {
    branchProductId: 'demo-milk',
    productId: 'milk',
    name: 'Farm Milk',
    description: 'Locally sourced whole milk, chilled daily.',
    brand: 'DairyCo',
    imageUrl: null,
    variantName: '1 litre',
    unitLabel: 'L',
    sellingPrice: 110,
    compareAtPrice: null,
  },
  {
    branchProductId: 'demo-rice',
    productId: 'rice',
    name: 'Premium Rice',
    description: 'Aromatic long-grain rice for family meals.',
    brand: 'Harvest',
    imageUrl: null,
    variantName: '5 kg',
    unitLabel: 'kg',
    sellingPrice: 760,
    compareAtPrice: 820,
  },
  {
    branchProductId: 'demo-coffee',
    productId: 'coffee',
    name: 'Morning Coffee',
    description: 'Smooth roasted coffee with a balanced finish.',
    brand: 'Bean House',
    imageUrl: null,
    variantName: '250 g',
    unitLabel: 'g',
    sellingPrice: 450,
    compareAtPrice: null,
  },
];
const demoBranchId = 'demo-branch';
const money = (minor: number | string, currency = 'BDT') =>
  `${currency} ${(Number(minor) / 100).toFixed(2)}`;

function Button({
  label,
  onPress,
  secondary = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        secondary && styles.secondaryButton,
        disabled && styles.disabledButton,
      ]}
    >
      <Text style={[styles.buttonText, secondary && styles.secondaryButtonText]}>{label}</Text>
    </Pressable>
  );
}

function ProductCard({
  product,
  onOpen,
  onAdd,
}: {
  product: Product;
  onOpen: () => void;
  onAdd: () => void;
}) {
  return (
    <View style={styles.productCard}>
      <Pressable onPress={onOpen} style={styles.productVisual}>
        <Text style={styles.productEmoji}>🛒</Text>
      </Pressable>
      <Pressable onPress={onOpen}>
        <Text style={styles.productName}>{product.name}</Text>
        <Text style={styles.productMeta}>
          {product.brand ?? 'SuperShop'} · {product.variantName ?? product.unitLabel ?? 'Each'}
        </Text>
        <Text style={styles.price}>{money(product.sellingPrice)}</Text>
      </Pressable>
      <Button label="Add to cart" onPress={onAdd} />
    </View>
  );
}

export default function App() {
  const config = useMemo<AppConfig>(() => getAppConfig(), []);
  const apiMode = isApiConfigured(config);
  const [screen, setScreen] = useState<Screen>('home');
  const [products, setProducts] = useState<Product[]>(demoProducts);
  const [cart, setCart] = useState<Cart>({
    id: 'demo-cart',
    branchId: demoBranchId,
    version: 1,
    items: [],
  });
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fulfillment, setFulfillment] = useState<'delivery' | 'pickup'>('pickup');

  useEffect(() => {
    if (!apiMode) return;
    setBusy(true);
    Promise.all([fetchCatalog(config), fetchCart(config), fetchOrders(config)])
      .then(([catalog, currentCart, currentOrders]) => {
        setProducts(catalog.items);
        setCart(currentCart);
        setOrders(currentOrders);
      })
      .catch((reason: unknown) =>
        setError(reason instanceof Error ? reason.message : 'Could not load the store.'),
      )
      .finally(() => setBusy(false));
  }, [apiMode, config]);

  const visibleProducts = products.filter(
    (product) =>
      product.name.toLowerCase().includes(search.toLowerCase()) ||
      product.brand?.toLowerCase().includes(search.toLowerCase()),
  );
  const cartCount = cart.items.reduce((total, item) => total + item.quantity, 0);
  const cartProducts = cart.items
    .map((item) => ({
      item,
      product: products.find((product) => product.branchProductId === item.branchProductId),
    }))
    .filter((entry): entry is { item: typeof entry.item; product: Product } =>
      Boolean(entry.product),
    );
  const cartTotal = cartProducts.reduce(
    (total, entry) => total + Number(entry.product.sellingPrice) * entry.item.quantity,
    0,
  );

  const addProduct = async (product: Product) => {
    setError(null);
    if (!apiMode) {
      setCart((current) => {
        const existing = current.items.find(
          (item) => item.branchProductId === product.branchProductId,
        );
        return existing
          ? {
              ...current,
              version: current.version + 1,
              items: current.items.map((item) =>
                item.branchProductId === product.branchProductId
                  ? { ...item, quantity: item.quantity + 1 }
                  : item,
              ),
            }
          : {
              ...current,
              version: current.version + 1,
              items: [
                ...current.items,
                {
                  id: `demo-item-${Date.now()}`,
                  branchProductId: product.branchProductId,
                  quantity: 1,
                },
              ],
            };
      });
      return;
    }
    if (!config.branchId) return;
    setBusy(true);
    try {
      setCart(
        await addCartItem(config, {
          branchId: config.branchId,
          branchProductId: product.branchProductId,
          quantity: 1,
          expectedVersion: cart.version || undefined,
        }),
      );
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Could not add that item.');
    } finally {
      setBusy(false);
    }
  };

  const changeQuantity = async (itemId: string, quantity: number) => {
    if (!apiMode) {
      setCart((current) => ({
        ...current,
        version: current.version + 1,
        items: current.items.map((item) =>
          item.id === itemId ? { ...item, quantity: Math.max(1, quantity) } : item,
        ),
      }));
      return;
    }
    setBusy(true);
    try {
      setCart(
        await updateCartItem(config, itemId, {
          quantity: Math.max(1, quantity),
          expectedVersion: cart.version,
        }),
      );
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Could not update the cart.');
    } finally {
      setBusy(false);
    }
  };

  const removeItem = async (itemId: string) => {
    if (!apiMode) {
      setCart((current) => ({
        ...current,
        version: current.version + 1,
        items: current.items.filter((item) => item.id !== itemId),
      }));
      return;
    }
    setBusy(true);
    try {
      setCart(await removeCartItem(config, itemId, cart.version));
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Could not remove the item.');
    } finally {
      setBusy(false);
    }
  };

  const placeOrder = async () => {
    if (!cartProducts.length) return;
    setBusy(true);
    setError(null);
    if (!apiMode) {
      const demoOrder: Order = {
        id: `demo-order-${Date.now()}`,
        orderNumber: `SS-${Math.floor(1000 + Math.random() * 9000)}`,
        status: 'pending',
        paymentStatus: 'unpaid',
        fulfillmentMethod: fulfillment,
        paymentMethod: fulfillment === 'pickup' ? 'pay_at_pickup' : 'cod',
        totalMinor: cartTotal,
        currency: 'BDT',
        createdAt: new Date().toISOString(),
      };
      setOrders((current) => [demoOrder, ...current]);
      setCart((current) => ({ ...current, items: [], version: current.version + 1 }));
      setScreen('success');
      setBusy(false);
      return;
    }
    if (!cart.id) {
      setError('Your cart is not ready for checkout.');
      setBusy(false);
      return;
    }
    try {
      const response = await submitCheckout(config, {
        cartId: cart.id,
        expectedVersion: cart.version,
        fulfillmentMethod: fulfillment,
        paymentMethod: fulfillment === 'pickup' ? 'pay_at_pickup' : 'cod',
        pickupBranchId: fulfillment === 'pickup' ? cart.branchId : undefined,
      });
      setOrders((current) => [response.order, ...current]);
      setCart((current) => ({ ...current, items: [], version: current.version + 1 }));
      setScreen('success');
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Checkout failed.');
    } finally {
      setBusy(false);
    }
  };

  const renderHome = () => (
    <>
      <View style={styles.hero}>
        <Text style={styles.eyebrow}>SUPERSHOP MARKET</Text>
        <Text style={styles.heroTitle}>Fresh essentials, delivered your way.</Text>
        <Text style={styles.heroText}>Shop trusted products from your neighborhood store.</Text>
      </View>
      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search products"
        placeholderTextColor="#79908a"
        style={styles.search}
      />
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Popular today</Text>
        <Text style={styles.sectionHint}>{visibleProducts.length} items</Text>
      </View>
      <View style={styles.productGrid}>
        {visibleProducts.map((product) => (
          <ProductCard
            key={product.branchProductId}
            product={product}
            onOpen={() => {
              setSelectedProduct(product);
              setScreen('product');
            }}
            onAdd={() => void addProduct(product)}
          />
        ))}
      </View>
      {!visibleProducts.length && (
        <Text style={styles.emptyText}>No products match your search.</Text>
      )}
    </>
  );

  const renderCart = () => (
    <>
      <Text style={styles.pageTitle}>Your cart</Text>
      {cartProducts.length ? (
        cartProducts.map(({ item, product }) => (
          <View key={item.id} style={styles.cartRow}>
            <View style={styles.cartIcon}>
              <Text>🛒</Text>
            </View>
            <View style={styles.cartInfo}>
              <Text style={styles.productName}>{product.name}</Text>
              <Text style={styles.productMeta}>{money(product.sellingPrice)} each</Text>
              <View style={styles.quantityRow}>
                <Pressable
                  onPress={() => void changeQuantity(item.id, item.quantity - 1)}
                  style={styles.quantityButton}
                >
                  <Text>−</Text>
                </Pressable>
                <Text style={styles.quantity}>{item.quantity}</Text>
                <Pressable
                  onPress={() => void changeQuantity(item.id, item.quantity + 1)}
                  style={styles.quantityButton}
                >
                  <Text>+</Text>
                </Pressable>
                <Pressable onPress={() => void removeItem(item.id)}>
                  <Text style={styles.removeText}>Remove</Text>
                </Pressable>
              </View>
            </View>
            <Text style={styles.lineTotal}>
              {money(Number(product.sellingPrice) * item.quantity)}
            </Text>
          </View>
        ))
      ) : (
        <Text style={styles.emptyText}>
          Your cart is empty. Add something fresh to get started.
        </Text>
      )}
      {cartProducts.length > 0 && (
        <View style={styles.checkoutCard}>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Estimated total</Text>
            <Text style={styles.total}>{money(cartTotal)}</Text>
          </View>
          <Text style={styles.disclaimer}>
            Final pricing is confirmed by the server at checkout.
          </Text>
          <Button label="Continue to checkout" onPress={() => setScreen('checkout')} />
        </View>
      )}
    </>
  );

  const renderOrders = () => (
    <>
      <Text style={styles.pageTitle}>Your orders</Text>
      {orders.length ? (
        orders.map((order) => (
          <View key={order.id} style={styles.orderCard}>
            <View>
              <Text style={styles.orderNumber}>{order.orderNumber}</Text>
              <Text style={styles.productMeta}>
                {new Date(order.createdAt).toLocaleDateString()} · {order.fulfillmentMethod}
              </Text>
            </View>
            <View style={styles.orderRight}>
              <Text style={styles.orderStatus}>{order.status.replace(/_/g, ' ')}</Text>
              <Text style={styles.price}>{money(order.totalMinor, order.currency)}</Text>
            </View>
          </View>
        ))
      ) : (
        <Text style={styles.emptyText}>Your completed orders will appear here.</Text>
      )}
    </>
  );

  const renderContent = () => {
    if (screen === 'cart') return renderCart();
    if (screen === 'orders') return renderOrders();
    if (screen === 'product' && selectedProduct)
      return (
        <>
          <Pressable onPress={() => setScreen('home')}>
            <Text style={styles.back}>‹ Back to products</Text>
          </Pressable>
          <View style={styles.detailVisual}>
            <Text style={styles.detailEmoji}>🛍️</Text>
          </View>
          <Text style={styles.pageTitle}>{selectedProduct.name}</Text>
          <Text style={styles.productMeta}>
            {selectedProduct.brand ?? 'SuperShop'} ·{' '}
            {selectedProduct.variantName ?? 'Everyday essential'}
          </Text>
          <Text style={styles.detailDescription}>{selectedProduct.description}</Text>
          <Text style={styles.detailPrice}>{money(selectedProduct.sellingPrice)}</Text>
          <Button
            label="Add to cart"
            onPress={() => {
              void addProduct(selectedProduct);
              setScreen('cart');
            }}
          />
        </>
      );
    if (screen === 'checkout')
      return (
        <>
          <Pressable onPress={() => setScreen('cart')}>
            <Text style={styles.back}>‹ Back to cart</Text>
          </Pressable>
          <Text style={styles.pageTitle}>Checkout</Text>
          <Text style={styles.formLabel}>How would you like to receive it?</Text>
          <View style={styles.choiceRow}>
            <Pressable
              onPress={() => setFulfillment('pickup')}
              style={[styles.choice, fulfillment === 'pickup' && styles.choiceSelected]}
            >
              <Text style={styles.choiceTitle}>Pick up</Text>
              <Text style={styles.choiceText}>Collect from your branch</Text>
            </Pressable>
            <Pressable
              onPress={() => setFulfillment('delivery')}
              style={[styles.choice, fulfillment === 'delivery' && styles.choiceSelected]}
            >
              <Text style={styles.choiceTitle}>Delivery</Text>
              <Text style={styles.choiceText}>Bring it to your door</Text>
            </Pressable>
          </View>
          <View style={styles.checkoutCard}>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Order total</Text>
              <Text style={styles.total}>{money(cartTotal)}</Text>
            </View>
            <Text style={styles.disclaimer}>
              Payment: {fulfillment === 'pickup' ? 'Pay at pickup' : 'Cash on delivery'}
            </Text>
            <Button
              label={busy ? 'Placing order…' : 'Place order'}
              onPress={() => void placeOrder()}
              disabled={busy}
            />
          </View>
        </>
      );
    if (screen === 'success')
      return (
        <View style={styles.success}>
          <Text style={styles.successEmoji}>✅</Text>
          <Text style={styles.pageTitle}>Order received</Text>
          <Text style={styles.detailDescription}>
            Your order has been placed and is now waiting for the store to confirm it.
          </Text>
          <Button label="View my orders" onPress={() => setScreen('orders')} />
          <Button label="Keep shopping" onPress={() => setScreen('home')} secondary />
        </View>
      );
    return renderHome();
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.app}>
        <View style={styles.header}>
          <View>
            <Text style={styles.logo}>SuperShop</Text>
            <Text style={styles.location}>
              {apiMode ? 'Connected store' : 'Demo store'} · Open now
            </Text>
          </View>
          <Pressable onPress={() => setScreen('orders')} style={styles.account}>
            <Text>◎</Text>
          </Pressable>
        </View>
        {error && (
          <Pressable onPress={() => setError(null)} style={styles.error}>
            <Text style={styles.errorText}>{error} ×</Text>
          </Pressable>
        )}
        <ScrollView contentContainerStyle={styles.content}>
          {busy && <ActivityIndicator color="#0f766e" style={styles.loader} />}
          {renderContent()}
        </ScrollView>
        <View style={styles.tabBar}>
          <Pressable onPress={() => setScreen('home')} style={styles.tab}>
            <Text style={[styles.tabIcon, screen === 'home' && styles.activeTab]}>⌂</Text>
            <Text style={[styles.tabLabel, screen === 'home' && styles.activeTab]}>Shop</Text>
          </Pressable>
          <Pressable onPress={() => setScreen('cart')} style={styles.tab}>
            <Text style={[styles.tabIcon, screen === 'cart' && styles.activeTab]}>🛒</Text>
            <Text style={[styles.tabLabel, screen === 'cart' && styles.activeTab]}>
              Cart {cartCount ? `(${cartCount})` : ''}
            </Text>
          </Pressable>
          <Pressable onPress={() => setScreen('orders')} style={styles.tab}>
            <Text style={[styles.tabIcon, screen === 'orders' && styles.activeTab]}>◷</Text>
            <Text style={[styles.tabLabel, screen === 'orders' && styles.activeTab]}>Orders</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f7faf8' },
  app: { flex: 1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 12,
    backgroundColor: '#fff',
  },
  logo: { color: '#0f766e', fontSize: 24, fontWeight: '800' },
  location: { color: '#64748b', fontSize: 12, marginTop: 3 },
  account: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#dff7ef',
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { padding: 20, paddingBottom: 100 },
  loader: { marginBottom: 8 },
  hero: { backgroundColor: '#0f766e', borderRadius: 22, padding: 22, marginBottom: 16 },
  eyebrow: { color: '#99f6e4', fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  heroTitle: { color: '#fff', fontSize: 28, lineHeight: 33, fontWeight: '800', marginTop: 8 },
  heroText: { color: '#ccfbf1', fontSize: 14, lineHeight: 20, marginTop: 8 },
  search: {
    backgroundColor: '#fff',
    borderColor: '#dbe7e2',
    borderWidth: 1,
    borderRadius: 13,
    padding: 14,
    fontSize: 15,
    color: '#173b36',
    marginBottom: 22,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: { color: '#173b36', fontSize: 20, fontWeight: '800' },
  sectionHint: { color: '#64748b', fontSize: 13 },
  productGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  productCard: {
    width: '48%',
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 10,
    marginBottom: 14,
    borderColor: '#e5eeea',
    borderWidth: 1,
  },
  productVisual: {
    height: 106,
    borderRadius: 12,
    backgroundColor: '#ecfdf5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  productEmoji: { fontSize: 42 },
  productName: { color: '#173b36', fontSize: 15, fontWeight: '700' },
  productMeta: { color: '#71827f', fontSize: 12, marginTop: 3 },
  price: { color: '#0f766e', fontSize: 16, fontWeight: '800', marginTop: 7, marginBottom: 10 },
  button: {
    backgroundColor: '#0f766e',
    borderRadius: 11,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  secondaryButton: { backgroundColor: '#e6f4f0', marginTop: 10 },
  secondaryButtonText: { color: '#0f766e' },
  disabledButton: { opacity: 0.55 },
  pageTitle: { color: '#173b36', fontSize: 28, fontWeight: '800', marginBottom: 8 },
  back: { color: '#0f766e', fontWeight: '700', marginBottom: 20 },
  emptyText: { color: '#64748b', lineHeight: 22, textAlign: 'center', paddingVertical: 40 },
  cartRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
  },
  cartIcon: {
    width: 54,
    height: 54,
    borderRadius: 12,
    backgroundColor: '#ecfdf5',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  cartInfo: { flex: 1 },
  quantityRow: { flexDirection: 'row', alignItems: 'center', marginTop: 9 },
  quantityButton: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: '#e6f4f0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quantity: { width: 28, textAlign: 'center', color: '#173b36', fontWeight: '700' },
  removeText: { color: '#c2413d', fontSize: 12, marginLeft: 12 },
  lineTotal: { color: '#173b36', fontWeight: '800', fontSize: 13 },
  checkoutCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    marginTop: 12,
    borderColor: '#e5eeea',
    borderWidth: 1,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  totalLabel: { color: '#64748b', fontSize: 14 },
  total: { color: '#173b36', fontSize: 20, fontWeight: '800' },
  disclaimer: { color: '#71827f', fontSize: 12, lineHeight: 18, marginBottom: 14 },
  detailVisual: {
    height: 210,
    borderRadius: 20,
    backgroundColor: '#ecfdf5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  detailEmoji: { fontSize: 84 },
  detailDescription: { color: '#64748b', fontSize: 15, lineHeight: 23, marginVertical: 14 },
  detailPrice: { color: '#0f766e', fontSize: 26, fontWeight: '800', marginBottom: 18 },
  formLabel: { color: '#173b36', fontSize: 15, fontWeight: '700', marginTop: 18, marginBottom: 10 },
  choiceRow: { flexDirection: 'row', gap: 10 },
  choice: {
    flex: 1,
    backgroundColor: '#fff',
    borderColor: '#dbe7e2',
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  choiceSelected: { borderColor: '#0f766e', backgroundColor: '#ecfdf5' },
  choiceTitle: { color: '#173b36', fontWeight: '800' },
  choiceText: { color: '#71827f', fontSize: 12, marginTop: 5, lineHeight: 17 },
  orderCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    marginBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  orderNumber: { color: '#173b36', fontSize: 16, fontWeight: '800' },
  orderRight: { alignItems: 'flex-end' },
  orderStatus: { color: '#0f766e', textTransform: 'capitalize', fontSize: 12, fontWeight: '700' },
  success: { alignItems: 'center', paddingTop: 50 },
  successEmoji: { fontSize: 58, marginBottom: 15 },
  error: {
    marginHorizontal: 20,
    marginTop: 10,
    padding: 12,
    backgroundColor: '#fff1f2',
    borderRadius: 10,
  },
  errorText: { color: '#be123c', fontSize: 13 },
  tabBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 76,
    backgroundColor: '#fff',
    borderTopColor: '#e5eeea',
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: 10,
  },
  tab: { alignItems: 'center', minWidth: 75 },
  tabIcon: { color: '#94a3b8', fontSize: 20 },
  tabLabel: { color: '#94a3b8', fontSize: 11, marginTop: 4, fontWeight: '700' },
  activeTab: { color: '#0f766e' },
});

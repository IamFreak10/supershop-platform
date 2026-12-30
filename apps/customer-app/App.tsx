import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ImageSourcePropType,
} from 'react-native';
import {
  addCartItem,
  addSavedListToCart,
  createSavedList,
  fetchCart,
  fetchSavedLists,
  fetchCatalog,
  fetchCategories,
  fetchCheckoutQuote,
  fetchNotifications,
  fetchOrderDetail,
  fetchOrders,
  fetchPaymentMethods,
  getAppConfig,
  isPublicApiConfigured,
  loginWithPassword,
  logoutSession,
  markAllNotificationsRead,
  markNotificationRead,
  removeCartItem,
  reorderOrder,
  sendOtp,
  submitCheckout,
  startSslcommerzPayment,
  updateCartItem,
  verifyOtp,
} from './src/api';
import {
  BagIcon,
  BellIcon,
  CheckIcon,
  ChevronIcon,
  ClockIcon,
  CloseIcon,
  MinusIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  ShopTabIcon,
  TruckIcon,
} from './src/components/Icons';
import { OrderTimeline, StatusBadge } from './src/components/StatusBadge';
import {
  DEMO_CATEGORIES,
  demoInitialNotifications,
  demoInitialOrderDetails,
  demoInitialOrders,
  demoProducts,
} from './src/demoProducts';
import {
  createIdempotencyKey,
  formatMoney,
  formatPaymentLabel,
  formatRelativeTime,
  formatStatusLabel,
  formatUnitPriceLabel,
  getDiscountPercent,
  groupByDayBucket,
  isActiveOrderStatus,
} from './src/helpers';
import { colors, displaySerif, radius, space, tabular } from './src/theme';
import type {
  AppConfig,
  AuthUser,
  Cart,
  CustomerNotification,
  Order,
  OrderDetail,
  Product,
  Quote,
  SavedList,
} from './src/types';

type Screen =
  | 'home'
  | 'product'
  | 'cart'
  | 'checkout'
  | 'auth'
  | 'orders'
  | 'orderDetail'
  | 'notifications'
  | 'success';

type AuthMode = 'otp' | 'password';

const DEMO_BRANCH_ID = 'demo-branch';

function getProductImageList(product: Product): ImageSourcePropType[] {
  if (product.images && product.images.length > 0) {
    return product.images.map((img) => ({ uri: img.imageUrl }));
  }
  if (product.imageUrl) {
    return [{ uri: product.imageUrl }];
  }
  if (product.localImages && product.localImages.length > 0) {
    return product.localImages;
  }
  if (product.localImage) {
    return [product.localImage];
  }
  return [];
}

function ProductImageBox({
  source,
  style,
  fallbackSize = 24,
}: {
  source?: ImageSourcePropType;
  style?: object;
  fallbackSize?: number;
}) {
  if (source) {
    return <Image source={source} style={[styles.imageFill, style]} resizeMode="cover" />;
  }
  return (
    <View style={[styles.imageFallback, style]}>
      <BagIcon color={colors.borderStrong} size={fallbackSize} />
    </View>
  );
}

function Stepper({
  quantity,
  onDecrement,
  onIncrement,
  compact = false,
  disabled = false,
}: {
  quantity: number;
  onDecrement: () => void;
  onIncrement: () => void;
  compact?: boolean;
  disabled?: boolean;
}) {
  return (
    <View
      style={[styles.stepper, compact && styles.stepperCompact, disabled && styles.btnDisabled]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Decrease quantity"
        disabled={disabled}
        onPress={onDecrement}
        hitSlop={6}
        style={[styles.stepperBtn, compact && styles.stepperBtnCompact]}
      >
        <MinusIcon color={colors.white} size={13} />
      </Pressable>
      <Text style={[styles.stepperValue, compact && styles.stepperValueCompact]}>{quantity}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Increase quantity"
        disabled={disabled}
        onPress={onIncrement}
        hitSlop={6}
        style={[styles.stepperBtn, compact && styles.stepperBtnCompact]}
      >
        <PlusIcon color={colors.white} size={13} />
      </Pressable>
    </View>
  );
}

export default function App() {
  const config = useMemo<AppConfig>(() => getAppConfig(), []);
  const livePublicMode = isPublicApiConfigured(config);

  const [sessionToken, setSessionToken] = useState<string | null>(config.accessToken ?? null);
  const [sessionUser, setSessionUser] = useState<AuthUser | null>(null);
  const liveAuthMode = livePublicMode && Boolean(sessionToken);

  const [screen, setScreen] = useState<Screen>('home');
  const [pendingAuthReturn, setPendingAuthReturn] = useState<Screen>('checkout');
  const [authBackScreen, setAuthBackScreen] = useState<Screen>('cart');
  const [branchName, setBranchName] = useState(livePublicMode ? 'Connected branch' : 'Demo branch');
  const [products, setProducts] = useState<Product[]>(livePublicMode ? [] : demoProducts);
  const [apiCategories, setApiCategories] = useState<string[]>([]);
  const [cart, setCart] = useState<Cart>({
    id: livePublicMode ? null : 'demo-cart',
    branchId: config.branchId ?? DEMO_BRANCH_ID,
    version: 1,
    items: [],
  });
  const [orders, setOrders] = useState<Order[]>(livePublicMode ? [] : demoInitialOrders);
  const [savedLists, setSavedLists] = useState<SavedList[]>([]);
  const [savedListName, setSavedListName] = useState('');
  const [demoOrderDetails, setDemoOrderDetails] =
    useState<Record<string, OrderDetail>>(demoInitialOrderDetails);
  const [selectedOrderDetail, setSelectedOrderDetail] = useState<OrderDetail | null>(null);
  const [notifications, setNotifications] = useState<CustomerNotification[]>(
    livePublicMode ? [] : demoInitialNotifications,
  );
  const [unreadCount, setUnreadCount] = useState<number>(
    livePublicMode ? 0 : demoInitialNotifications.filter((n) => !n.readAt).length,
  );
  const [notifFilter, setNotifFilter] = useState<'all' | 'unread'>('all');

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('All');

  const [busy, setBusy] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [orderDetailError, setOrderDetailError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [fulfillment, setFulfillment] = useState<'delivery' | 'pickup'>('pickup');
  const [sandboxPaymentEnabled, setSandboxPaymentEnabled] = useState(false);
  const [sandboxPaymentSelected, setSandboxPaymentSelected] = useState(false);
  const [orderNotes, setOrderNotes] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const checkoutKeyRef = useRef<{ signature: string; key: string } | null>(null);
  const [lastOrderNumber, setLastOrderNumber] = useState<string | null>(null);
  const [lastOrderId, setLastOrderId] = useState<string | null>(null);
  const [lastOrderDetailId, setLastOrderDetailId] = useState<string | null>(null);

  // Auth form state (OTP + Email/Password fallback)
  const [authMode, setAuthMode] = useState<AuthMode>('otp');
  const [phoneInput, setPhoneInput] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpDisplayName, setOtpDisplayName] = useState('');
  const [otpDevHint, setOtpDevHint] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');

  const loadCatalog = useCallback(async () => {
    if (!livePublicMode) return;
    setBusy(true);
    setCatalogError(null);
    try {
      const [catalog, cats] = await Promise.all([
        fetchCatalog(config),
        fetchCategories(config).catch(() => []),
      ]);
      setBranchName(catalog.branch.name);
      setProducts(catalog.items);
      const fromApi = cats.map((c) => c.name);
      const fromProducts = catalog.items
        .map((p) => p.category)
        .filter((c): c is string => Boolean(c));
      const merged = Array.from(new Set([...fromApi, ...fromProducts]));
      setApiCategories(merged);
    } catch (reason: unknown) {
      setCatalogError(reason instanceof Error ? reason.message : 'Could not load the store.');
    } finally {
      setBusy(false);
    }
  }, [config, livePublicMode]);

  const loadAuthedData = useCallback(
    async (tokenOverride?: string | null) => {
      const activeToken = tokenOverride ?? sessionToken;
      if (!livePublicMode || !activeToken) return;
      try {
        const [currentCart, currentOrders, currentNotifications] = await Promise.all([
          fetchCart(config, activeToken),
          fetchOrders(config, activeToken),
          fetchNotifications(config, false, activeToken),
        ]);
        setCart(currentCart);
        setOrders(currentOrders);
        setNotifications(currentNotifications.items);
        setUnreadCount(currentNotifications.unreadCount);
      } catch (reason: unknown) {
        setError(reason instanceof Error ? reason.message : 'Could not refresh account data.');
      }
    },
    [config, livePublicMode, sessionToken],
  );

  const handlePaymentReturn = useCallback(
    (url: string) => {
      let params: URLSearchParams;
      try {
        params = new URL(url).searchParams;
      } catch {
        return;
      }
      const paymentResult = params.get('sslcommerz');
      if (!paymentResult) return;
      const messages: Record<string, string> = {
        success: 'SSLCommerz sandbox payment was validated.',
        review: 'Sandbox payment is pending manual review and is not marked paid.',
        failed: 'Sandbox payment was not completed or could not be validated.',
        cancelled: 'Sandbox payment was cancelled.',
      };
      setNotice(messages[paymentResult] ?? 'Returned from SSLCommerz sandbox.');
      const orderId = params.get('orderId');
      if (orderId) setLastOrderId(orderId);
      setScreen('orders');
      void loadAuthedData();
    },
    [loadAuthedData],
  );

  useEffect(() => {
    if (!livePublicMode) return;
    void loadCatalog();
  }, [livePublicMode, loadCatalog]);

  useEffect(() => {
    const subscription = Linking.addEventListener('url', ({ url }) => handlePaymentReturn(url));
    void Linking.getInitialURL()
      .then((url) => {
        if (url) handlePaymentReturn(url);
      })
      .catch((reason: unknown) => {
        setError(
          reason instanceof Error ? reason.message : 'Could not read the payment return URL.',
        );
      });
    return () => subscription.remove();
  }, [handlePaymentReturn]);

  useEffect(() => {
    if (!liveAuthMode) return;
    void loadAuthedData();
  }, [liveAuthMode, loadAuthedData]);

  useEffect(() => {
    if (!liveAuthMode) {
      setSandboxPaymentEnabled(false);
      setSandboxPaymentSelected(false);
      return;
    }
    void fetchPaymentMethods(config, sessionToken)
      .then((result) => {
        setSandboxPaymentEnabled(result.sslcommerzSandboxEnabled);
        if (!result.sslcommerzSandboxEnabled) setSandboxPaymentSelected(false);
      })
      .catch((reason: unknown) => {
        setSandboxPaymentEnabled(false);
        setSandboxPaymentSelected(false);
        setError(reason instanceof Error ? reason.message : 'Could not load payment options.');
      });
  }, [config, liveAuthMode, sessionToken]);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = setTimeout(() => setOtpCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [otpCooldown]);

  const refreshOrdersAndAlerts = useCallback(async () => {
    if (!liveAuthMode) {
      setNotice('Demo data refreshed.');
      return;
    }
    setBusy(true);
    setError(null);
    setOrdersError(null);
    try {
      const [currentOrders, currentNotifications, currentLists] = await Promise.all([
        fetchOrders(config, sessionToken),
        fetchNotifications(config, false, sessionToken),
        fetchSavedLists(config, sessionToken),
      ]);
      setOrders(currentOrders);
      setNotifications(currentNotifications.items);
      setUnreadCount(currentNotifications.unreadCount);
      setSavedLists(currentLists);
    } catch (reason: unknown) {
      const message = reason instanceof Error ? reason.message : 'Could not refresh orders.';
      setOrdersError(message);
      setError(message);
    } finally {
      setBusy(false);
    }
  }, [config, liveAuthMode, sessionToken]);

  const loadQuote = useCallback(async () => {
    if (!liveAuthMode || !cart.id || cart.items.length === 0) {
      setQuote(null);
      setQuoteError(null);
      return;
    }
    setQuoteLoading(true);
    setQuoteError(null);
    try {
      const nextQuote = await fetchCheckoutQuote(
        config,
        {
          cartId: cart.id,
          expectedVersion: cart.version,
          fulfillmentMethod: fulfillment,
          pickupBranchId: fulfillment === 'pickup' ? cart.branchId : undefined,
        },
        sessionToken,
      );
      setQuote(nextQuote);
    } catch (reason: unknown) {
      setQuote(null);
      setQuoteError(reason instanceof Error ? reason.message : 'Could not calculate order quote.');
    } finally {
      setQuoteLoading(false);
    }
  }, [
    cart.branchId,
    cart.id,
    cart.items.length,
    cart.version,
    config,
    fulfillment,
    liveAuthMode,
    sessionToken,
  ]);

  useEffect(() => {
    if (screen === 'checkout' && liveAuthMode) {
      void loadQuote();
    }
  }, [screen, liveAuthMode, loadQuote]);

  const categories = useMemo(() => {
    if (!livePublicMode) return [...DEMO_CATEGORIES];
    return apiCategories.length > 0 ? ['All', ...apiCategories] : [];
  }, [apiCategories, livePublicMode]);

  const visibleProducts = products.filter((product) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      product.name.toLowerCase().includes(q) ||
      Boolean(product.brand?.toLowerCase().includes(q));
    const matchesCategory =
      category === 'All' ||
      !categories.length ||
      product.category === category ||
      Boolean(product.categories?.some((c) => c.name === category || c.slug === category));
    return matchesSearch && matchesCategory;
  });

  const cartItemByProduct = useMemo(() => {
    const map = new Map<string, { id: string; quantity: number }>();
    for (const item of cart.items) {
      map.set(item.branchProductId, { id: item.id, quantity: Number(item.quantity) });
    }
    return map;
  }, [cart.items]);

  const cartCount = cart.items.reduce((total, item) => total + Number(item.quantity), 0);
  const cartProducts = cart.items
    .map((item) => ({
      item,
      product: products.find((product) => product.branchProductId === item.branchProductId),
    }))
    .filter((entry): entry is { item: typeof entry.item; product: Product } =>
      Boolean(entry.product),
    );
  const cartSubtotal = cartProducts.reduce(
    (total, entry) => total + Number(entry.product.sellingPrice) * Number(entry.item.quantity),
    0,
  );

  const resetCheckoutAttempt = () => {
    checkoutKeyRef.current = null;
  };

  const addProduct = async (product: Product) => {
    setError(null);
    setNotice(null);
    resetCheckoutAttempt();
    if (!liveAuthMode) {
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
                  ? { ...item, quantity: Number(item.quantity) + 1 }
                  : item,
              ),
            }
          : {
              ...current,
              version: current.version + 1,
              items: [
                ...current.items,
                {
                  id: `guest-item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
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
        await addCartItem(
          config,
          {
            branchId: config.branchId,
            branchProductId: product.branchProductId,
            quantity: 1,
            expectedVersion: cart.id ? cart.version : undefined,
          },
          sessionToken,
        ),
      );
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Could not add that item.');
    } finally {
      setBusy(false);
    }
  };

  const updateQty = async (itemId: string, nextQty: number) => {
    setError(null);
    resetCheckoutAttempt();
    if (nextQty <= 0) {
      await removeItem(itemId);
      return;
    }
    if (!liveAuthMode) {
      setCart((current) => ({
        ...current,
        version: current.version + 1,
        items: current.items.map((item) =>
          item.id === itemId ? { ...item, quantity: nextQty } : item,
        ),
      }));
      return;
    }
    setBusy(true);
    try {
      setCart(
        await updateCartItem(
          config,
          itemId,
          {
            quantity: nextQty,
            expectedVersion: cart.version,
          },
          sessionToken,
        ),
      );
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Could not update the cart.');
    } finally {
      setBusy(false);
    }
  };

  const removeItem = async (itemId: string) => {
    setError(null);
    resetCheckoutAttempt();
    if (!liveAuthMode) {
      setCart((current) => ({
        ...current,
        version: current.version + 1,
        items: current.items.filter((item) => item.id !== itemId),
      }));
      return;
    }
    setBusy(true);
    try {
      setCart(await removeCartItem(config, itemId, cart.version, sessionToken));
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Could not remove the item.');
    } finally {
      setBusy(false);
    }
  };

  const syncGuestCartAndRefresh = async (nextToken: string): Promise<string | null> => {
    if (!config.branchId) return null;
    const guestItems = [...cart.items];
    let syncWarning: string | null = null;
    try {
      let serverCart = await fetchCart(config, nextToken);
      for (const item of guestItems) {
        try {
          serverCart = await addCartItem(
            config,
            {
              branchId: config.branchId,
              branchProductId: item.branchProductId,
              quantity: Number(item.quantity),
              expectedVersion: serverCart.id ? serverCart.version : undefined,
            },
            nextToken,
          );
        } catch (reason: unknown) {
          syncWarning =
            reason instanceof Error
              ? `Some cart items could not be synced: ${reason.message}`
              : 'Some cart items could not be synced.';
        }
      }
      setCart(serverCart);
    } catch (reason: unknown) {
      syncWarning =
        reason instanceof Error
          ? `Could not load saved cart: ${reason.message}`
          : 'Could not load saved cart.';
    }

    setOrdersError(null);
    try {
      const [currentOrders, currentNotifications] = await Promise.all([
        fetchOrders(config, nextToken),
        fetchNotifications(config, false, nextToken),
      ]);
      setOrders(currentOrders);
      setNotifications(currentNotifications.items);
      setUnreadCount(currentNotifications.unreadCount);
    } catch (reason: unknown) {
      const message =
        reason instanceof Error ? reason.message : 'Could not load orders and alerts.';
      setOrdersError(message);
      syncWarning = syncWarning ?? message;
    }

    return syncWarning;
  };

  const handleSendOtp = async () => {
    setError(null);
    setNotice(null);
    if (!phoneInput.trim()) {
      setError('Enter your phone number to receive a verification code.');
      return;
    }
    if (otpCooldown > 0) return;
    setBusy(true);
    try {
      const res = await sendOtp(config, phoneInput.trim());
      setOtpSent(true);
      setOtpCode('');
      setOtpCooldown(30);
      setOtpDevHint(res.devCode ?? null);
      setNotice('Verification code sent. Enter the 6-digit code below.');
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Could not send verification code.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    setError(null);
    setNotice(null);
    if (otpCode.trim().length !== 6) {
      setError('Enter the 6-digit verification code.');
      return;
    }
    setBusy(true);
    try {
      const res = await verifyOtp(config, {
        phone: phoneInput.trim(),
        code: otpCode.trim(),
        displayName: otpDisplayName.trim() || undefined,
      });
      setSessionToken(res.accessToken);
      setSessionUser(res.user);
      setOtpCode('');
      setOtpDevHint(null);
      setOtpCooldown(0);
      const syncWarning = await syncGuestCartAndRefresh(res.accessToken);
      if (syncWarning) setError(syncWarning);
      setScreen(pendingAuthReturn);
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordLogin = async () => {
    setError(null);
    setNotice(null);
    if (!emailInput.trim() || !passwordInput) {
      setError('Enter your email and password.');
      return;
    }
    setBusy(true);
    try {
      const res = await loginWithPassword(config, {
        email: emailInput.trim(),
        password: passwordInput,
      });
      setSessionToken(res.accessToken);
      setSessionUser(res.user);
      setPasswordInput('');
      const syncWarning = await syncGuestCartAndRefresh(res.accessToken);
      if (syncWarning) setError(syncWarning);
      setScreen(pendingAuthReturn);
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    const activeToken = sessionToken;
    setBusy(true);
    setError(null);
    try {
      if (livePublicMode && activeToken) {
        await logoutSession(config, activeToken).catch(() => {});
      }
      setSessionToken(null);
      setSessionUser(null);
      setCart({
        id: null,
        branchId: config.branchId ?? DEMO_BRANCH_ID,
        version: 0,
        items: [],
      });
      setOrders([]);
      setSelectedOrderDetail(null);
      setNotifications([]);
      setUnreadCount(0);
      setQuote(null);
      setQuoteError(null);
      setOrdersError(null);
      setOrderDetailError(null);
      setOtpSent(false);
      setOtpCode('');
      setOtpDevHint(null);
      setOtpCooldown(0);
      resetCheckoutAttempt();
      setScreen('home');
      setNotice('Signed out.');
    } finally {
      setBusy(false);
    }
  };

  const requireAuthOrNavigate = (target: Screen) => {
    if (livePublicMode && !liveAuthMode) {
      setPendingAuthReturn(target);
      setAuthBackScreen(screen === 'auth' ? 'home' : screen);
      setError(null);
      setScreen('auth');
      return;
    }
    setScreen(target);
  };

  const placeOrder = async () => {
    if (!cartProducts.length || busy) return;
    if (livePublicMode && !liveAuthMode) {
      setPendingAuthReturn('checkout');
      setScreen('auth');
      return;
    }
    setBusy(true);
    setError(null);
    if (!liveAuthMode) {
      const orderId = `demo-order-${Date.now()}`;
      const orderNumber = `SS-${Math.floor(1043 + Math.random() * 8900)}`;
      const nowIso = new Date().toISOString();
      const demoOrder: Order = {
        id: orderId,
        orderNumber,
        branchId: DEMO_BRANCH_ID,
        status: 'pending',
        paymentStatus: 'unpaid',
        fulfillmentMethod: fulfillment,
        paymentMethod: fulfillment === 'pickup' ? 'pay_at_pickup' : 'cod',
        subtotalMinor: cartSubtotal,
        discountMinor: 0,
        taxMinor: 0,
        deliveryFeeMinor: 0,
        totalMinor: cartSubtotal,
        currency: 'BDT',
        notes: orderNotes.trim() || null,
        createdAt: nowIso,
      };
      const demoDetail: OrderDetail = {
        order: demoOrder,
        branch: {
          id: DEMO_BRANCH_ID,
          name: 'Demo branch',
          code: 'DEMO-01',
          address: 'Demo mode order — not sent to a live store.',
        },
        items: cartProducts.map(({ item, product }, idx) => ({
          id: `demo-oi-${Date.now()}-${idx}`,
          branchProductId: product.branchProductId,
          productName: product.name,
          variantName: product.variantName,
          sku: null,
          quantity: item.quantity,
          unitPriceMinor: Number(product.sellingPrice),
          discountMinor: 0,
          taxMinor: 0,
          lineTotalMinor: Number(product.sellingPrice) * Number(item.quantity),
        })),
        history: [
          {
            id: `demo-hist-${Date.now()}`,
            fromStatus: null,
            toStatus: 'pending',
            reason: 'Order placed in demo mode',
            createdAt: nowIso,
          },
        ],
      };
      const demoNotif: CustomerNotification = {
        id: `demo-notif-${Date.now()}`,
        orderId,
        type: 'order.placed',
        title: `Order #${orderNumber} received`,
        body: 'Your demo order is waiting for confirmation.',
        data: { orderId, orderNumber, status: 'pending' },
        readAt: null,
        createdAt: nowIso,
      };
      setOrders((current) => [demoOrder, ...current]);
      setDemoOrderDetails((current) => ({ ...current, [orderId]: demoDetail }));
      setNotifications((current) => [demoNotif, ...current]);
      setUnreadCount((count) => count + 1);
      setCart((current) => ({ ...current, items: [], version: current.version + 1 }));
      setLastOrderNumber(orderNumber);
      setLastOrderId(orderId);
      setOrderNotes('');
      setQuote(null);
      resetCheckoutAttempt();
      setScreen('success');
      setBusy(false);
      return;
    }
    if (!cart.id) {
      setError('Your cart is not ready for checkout.');
      setBusy(false);
      return;
    }
    const trimmedNotes = orderNotes.trim();
    const payloadSignature = JSON.stringify({
      cartId: cart.id,
      expectedVersion: cart.version,
      fulfillmentMethod: fulfillment,
      paymentMethod: sandboxPaymentSelected
        ? 'sslcommerz_sandbox'
        : fulfillment === 'pickup'
          ? 'pay_at_pickup'
          : 'cod',
      notes: trimmedNotes,
    });
    const idempotencyKey =
      checkoutKeyRef.current?.signature === payloadSignature
        ? checkoutKeyRef.current.key
        : createIdempotencyKey('mobile');
    checkoutKeyRef.current = { signature: payloadSignature, key: idempotencyKey };
    try {
      const response = await submitCheckout(
        config,
        {
          cartId: cart.id,
          expectedVersion: cart.version,
          fulfillmentMethod: fulfillment,
          paymentMethod: sandboxPaymentSelected
            ? 'sslcommerz_sandbox'
            : fulfillment === 'pickup'
              ? 'pay_at_pickup'
              : 'cod',
          pickupBranchId: fulfillment === 'pickup' ? cart.branchId : undefined,
          notes: trimmedNotes || undefined,
        },
        idempotencyKey,
        sessionToken,
      );
      if (sandboxPaymentSelected) {
        const payment = await startSslcommerzPayment(config, response.order.id, sessionToken);
        await Linking.openURL(payment.paymentUrl);
        return;
      }
      setOrders((current) => [response.order, ...current]);
      setCart((current) => ({ ...current, id: null, items: [], version: 0 }));
      setLastOrderNumber(response.order.orderNumber);
      setLastOrderId(response.order.id);
      setOrderNotes('');
      setQuote(null);
      resetCheckoutAttempt();
      setScreen('success');
      // Refresh notifications in background so the new order.placed alert shows up.
      fetchNotifications(config, false, sessionToken)
        .then((res) => {
          setNotifications(res.items);
          setUnreadCount(res.unreadCount);
        })
        .catch(() => {});
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Checkout failed.');
    } finally {
      setBusy(false);
    }
  };

  const openOrderDetail = async (orderId: string) => {
    setError(null);
    setOrderDetailError(null);
    setLastOrderDetailId(orderId);
    setScreen('orderDetail');
    if (!liveAuthMode) {
      const existing = demoOrderDetails[orderId];
      if (existing) {
        setSelectedOrderDetail(existing);
        return;
      }
      const order = orders.find((o) => o.id === orderId);
      setSelectedOrderDetail(
        order
          ? {
              order,
              branch: null,
              items: [],
              history: [
                {
                  id: `fallback-${order.id}`,
                  fromStatus: null,
                  toStatus: order.status,
                  reason: null,
                  createdAt: order.createdAt,
                },
              ],
            }
          : null,
      );
      return;
    }
    setBusy(true);
    setSelectedOrderDetail(null);
    try {
      const detail = await fetchOrderDetail(config, orderId, sessionToken);
      setSelectedOrderDetail(detail);
    } catch (reason: unknown) {
      const message = reason instanceof Error ? reason.message : 'Could not load order details.';
      setOrderDetailError(message);
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  const handleReorder = async (orderId: string) => {
    setError(null);
    setNotice(null);
    if (!liveAuthMode) {
      const detail = demoOrderDetails[orderId];
      if (detail?.items.length) {
        setCart((current) => {
          const nextItems = [...current.items];
          for (const item of detail.items) {
            const quantity = Number(item.quantity);
            const existing = nextItems.find(
              (entry) => entry.branchProductId === item.branchProductId,
            );
            if (existing) {
              existing.quantity += quantity;
            } else {
              nextItems.push({
                id: `demo-${item.branchProductId}`,
                branchProductId: item.branchProductId,
                quantity,
              });
            }
          }
          return { ...current, items: nextItems, version: current.version + 1 };
        });
      }
      setNotice(
        detail?.items.length ? 'Order items added to cart.' : 'No items available to reorder.',
      );
      setScreen('cart');
      return;
    }

    setBusy(true);
    try {
      const result = await reorderOrder(config, orderId, sessionToken);
      setCart(result.cart);
      setNotice(
        result.skipped.length
          ? `${result.addedCount} items added. ${result.skipped.length} unavailable items were skipped.`
          : `${result.addedCount} items added to cart.`,
      );
      setScreen('cart');
    } catch (reason: unknown) {
      const message = reason instanceof Error ? reason.message : 'Could not reorder this order.';
      setError(message);
      setNotice(message);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSavedList = async () => {
    if (!liveAuthMode || !savedListName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const created = await createSavedList(
        config,
        { branchId: config.branchId ?? DEMO_BRANCH_ID, name: savedListName.trim() },
        sessionToken,
      );
      setSavedLists((current) => [created, ...current]);
      setSavedListName('');
      setNotice('Saved list created.');
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Could not create saved list.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddSavedListToCart = async (listId: string) => {
    if (!liveAuthMode) return;
    setBusy(true);
    setError(null);
    try {
      const result = await addSavedListToCart(config, listId, sessionToken);
      setCart(result.cart);
      setNotice(
        result.skipped.length
          ? `${result.addedCount} items added. ${result.skipped.length} unavailable items were skipped.`
          : `${result.addedCount} items added to cart.`,
      );
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Could not add saved list to cart.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenNotification = async (notification: CustomerNotification) => {
    if (!notification.readAt) {
      if (!liveAuthMode) {
        const readAt = new Date().toISOString();
        setNotifications((current) =>
          current.map((item) => (item.id === notification.id ? { ...item, readAt } : item)),
        );
        setUnreadCount((count) => Math.max(0, count - 1));
      } else {
        try {
          const updated = await markNotificationRead(config, notification.id, sessionToken);
          setNotifications((current) =>
            current.map((item) =>
              item.id === notification.id ? { ...item, readAt: updated.readAt } : item,
            ),
          );
          setUnreadCount((count) => Math.max(0, count - 1));
        } catch (reason: unknown) {
          setError(reason instanceof Error ? reason.message : 'Could not mark alert as read.');
        }
      }
    }
    if (notification.orderId) {
      await openOrderDetail(notification.orderId);
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;
    if (!liveAuthMode) {
      const nowIso = new Date().toISOString();
      setNotifications((current) =>
        current.map((item) => (item.readAt ? item : { ...item, readAt: nowIso })),
      );
      setUnreadCount(0);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await markAllNotificationsRead(config, sessionToken);
      const nowIso = new Date().toISOString();
      setNotifications((current) =>
        current.map((item) => (item.readAt ? item : { ...item, readAt: nowIso })),
      );
      setUnreadCount(0);
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Could not mark alerts read.');
    } finally {
      setBusy(false);
    }
  };

  const openProduct = (product: Product) => {
    setSelectedProduct(product);
    setActiveImageIdx(0);
    setScreen('product');
  };

  const activeOrder = orders.find((order) => isActiveOrderStatus(order.status)) ?? null;

  const renderHome = () => (
    <>
      <View style={styles.catalogIntro}>
        <Text style={styles.catalogIntroTitle}>Daily provisions</Text>
        <Text style={styles.catalogIntroSub}>
          Fresh groceries from {branchName} for pickup or delivery.
        </Text>
      </View>

      <View style={styles.searchBar}>
        <SearchIcon color={colors.inkMuted} size={17} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search groceries, brands…"
          placeholderTextColor={colors.inkMuted}
          returnKeyType="search"
          accessibilityLabel="Search products"
          style={styles.searchInput}
        />
        {search.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            hitSlop={10}
            onPress={() => setSearch('')}
            style={styles.iconHit}
          >
            <CloseIcon color={colors.inkMuted} size={15} />
          </Pressable>
        )}
      </View>

      {categories.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryRow}
        >
          {categories.map((cat) => {
            const active = category === cat;
            return (
              <Pressable
                key={cat}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setCategory(cat)}
                style={[styles.categoryChip, active && styles.categoryChipActive]}
              >
                <Text style={[styles.categoryText, active && styles.categoryTextActive]}>
                  {cat}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {catalogError ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>Could not load catalog</Text>
          <Text style={styles.emptyBody}>{catalogError}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void loadCatalog()}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>
              {category === 'All' ? 'Store catalog' : category}
            </Text>
            <Text style={styles.sectionCount}>
              {visibleProducts.length} {visibleProducts.length === 1 ? 'item' : 'items'}
            </Text>
          </View>

          {visibleProducts.length === 0 && !busy ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>
                {products.length === 0 ? 'No products available yet' : 'No matching products'}
              </Text>
              <Text style={styles.emptyBody}>
                {products.length === 0
                  ? 'This branch does not have active items listed right now.'
                  : 'Try another keyword or clear your category filter to browse all items.'}
              </Text>
              {products.length > 0 && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setSearch('');
                    setCategory('All');
                  }}
                  style={styles.secondaryBtn}
                >
                  <Text style={styles.secondaryBtnText}>Show all products</Text>
                </Pressable>
              )}
            </View>
          ) : (
            <View style={styles.productGrid}>
              {visibleProducts.map((product) => {
                const imageList = getProductImageList(product);
                const discount = getDiscountPercent(product.sellingPrice, product.compareAtPrice);
                const entry = cartItemByProduct.get(product.branchProductId);
                return (
                  <View key={product.branchProductId} style={styles.productCard}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`View ${product.name}`}
                      onPress={() => openProduct(product)}
                      style={styles.productMediaWrap}
                    >
                      <ProductImageBox source={imageList[0]} fallbackSize={28} />
                      {discount !== null && (
                        <View style={styles.discountBadge}>
                          <Text style={styles.discountText}>-{discount}%</Text>
                        </View>
                      )}
                    </Pressable>

                    <Pressable onPress={() => openProduct(product)} style={styles.productMetaBlock}>
                      <Text style={styles.productName} numberOfLines={2}>
                        {product.name}
                      </Text>
                      <Text style={styles.productUnit} numberOfLines={1}>
                        {product.variantName ?? product.unitLabel ?? '1 unit'}
                        {product.brand ? ` · ${product.brand}` : ''}
                      </Text>
                    </Pressable>

                    <View style={styles.productBottomRow}>
                      <View style={styles.priceStack}>
                        <Text style={styles.price}>{formatMoney(product.sellingPrice)}</Text>
                        <Text style={styles.unitPriceHint} numberOfLines={1}>
                          {formatUnitPriceLabel(
                            Number(product.sellingPrice),
                            'BDT',
                            product.unitLabel,
                            product.variantName,
                          )}
                        </Text>
                        {product.compareAtPrice !== null &&
                          product.compareAtPrice > product.sellingPrice && (
                            <Text style={styles.comparePrice}>
                              {formatMoney(product.compareAtPrice)}
                            </Text>
                          )}
                      </View>

                      {entry ? (
                        <Stepper
                          compact
                          disabled={busy}
                          quantity={entry.quantity}
                          onDecrement={() => void updateQty(entry.id, entry.quantity - 1)}
                          onIncrement={() => void updateQty(entry.id, entry.quantity + 1)}
                        />
                      ) : (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Add ${product.name} to cart`}
                          disabled={busy}
                          onPress={() => void addProduct(product)}
                          style={({ pressed }) => [
                            styles.addBtn,
                            pressed && styles.addBtnPressed,
                            busy && styles.btnDisabled,
                          ]}
                        >
                          <Text style={styles.addBtnText}>Add</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </>
      )}
    </>
  );

  const renderProductDetail = (product: Product) => {
    const gallery = getProductImageList(product);
    const activeSrc = gallery[activeImageIdx] ?? gallery[0];
    const discount = getDiscountPercent(product.sellingPrice, product.compareAtPrice);
    const entry = cartItemByProduct.get(product.branchProductId);

    return (
      <View style={styles.detailWrap}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setScreen('home')}
          style={styles.backRow}
        >
          <ChevronIcon color={colors.ink} size={16} direction="left" />
          <Text style={styles.backLabel}>Back to catalog</Text>
        </Pressable>

        <View style={styles.detailMediaCard}>
          <ProductImageBox source={activeSrc} fallbackSize={42} />
          {discount !== null && (
            <View style={[styles.discountBadge, { top: 12, left: 12 }]}>
              <Text style={styles.discountText}>Save {discount}%</Text>
            </View>
          )}
        </View>

        {gallery.length > 1 && (
          <View style={styles.thumbRow}>
            {gallery.map((src, idx) => (
              <Pressable
                key={idx}
                accessibilityRole="button"
                accessibilityLabel={`Show product image ${idx + 1}`}
                onPress={() => setActiveImageIdx(idx)}
                style={[styles.thumbBox, activeImageIdx === idx && styles.thumbBoxActive]}
              >
                <Image source={src} style={styles.imageFill} resizeMode="cover" />
              </Pressable>
            ))}
          </View>
        )}

        <View style={styles.detailInfo}>
          <Text style={styles.detailBrand}>
            {product.brand ?? 'SuperShop'} · {product.variantName ?? product.unitLabel ?? '1 unit'}
          </Text>
          <Text style={styles.detailTitle}>{product.name}</Text>

          <View style={styles.detailPriceRow}>
            <Text style={styles.detailPrice}>{formatMoney(product.sellingPrice)}</Text>
            {product.compareAtPrice !== null && product.compareAtPrice > product.sellingPrice && (
              <Text style={styles.detailCompare}>{formatMoney(product.compareAtPrice)}</Text>
            )}
          </View>

          {product.description ? (
            <Text style={styles.detailDesc}>{product.description}</Text>
          ) : null}
        </View>

        {entry ? (
          <View style={styles.detailActions}>
            <Stepper
              disabled={busy}
              quantity={entry.quantity}
              onDecrement={() => void updateQty(entry.id, entry.quantity - 1)}
              onIncrement={() => void updateQty(entry.id, entry.quantity + 1)}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => setScreen('cart')}
              style={[styles.primaryBtn, { flex: 1 }]}
            >
              <Text style={styles.primaryBtnText}>View cart</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void addProduct(product)}
            style={({ pressed }) => [
              styles.primaryBtn,
              pressed && styles.primaryBtnPressed,
              busy && styles.btnDisabled,
            ]}
          >
            <Text style={styles.primaryBtnText}>Add to cart</Text>
          </Pressable>
        )}
      </View>
    );
  };

  const renderCart = () => (
    <View style={styles.stack}>
      <Text style={styles.pageTitle}>Cart</Text>
      {cartProducts.length === 0 ? (
        <View style={styles.emptyCard}>
          <BagIcon color={colors.borderStrong} size={28} />
          <Text style={styles.emptyTitle}>Your cart is empty</Text>
          <Text style={styles.emptyBody}>Add items from the store catalog to start an order.</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setScreen('home')}
            style={styles.secondaryBtn}
          >
            <Text style={styles.secondaryBtnText}>Browse products</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={styles.listCard}>
            {cartProducts.map(({ item, product }, idx) => {
              const gallery = getProductImageList(product);
              return (
                <View key={item.id}>
                  {idx > 0 && <View style={styles.rowDivider} />}
                  <View style={styles.cartRow}>
                    <View style={styles.cartThumb}>
                      <ProductImageBox source={gallery[0]} fallbackSize={18} />
                    </View>
                    <View style={styles.cartMeta}>
                      <Text style={styles.cartName} numberOfLines={1}>
                        {product.name}
                      </Text>
                      <Text style={styles.cartUnit}>
                        {product.variantName ?? product.unitLabel ?? '1 unit'} ·{' '}
                        {formatMoney(product.sellingPrice)}
                      </Text>
                      <View style={styles.cartControlRow}>
                        <Stepper
                          compact
                          disabled={busy}
                          quantity={Number(item.quantity)}
                          onDecrement={() => void updateQty(item.id, Number(item.quantity) - 1)}
                          onIncrement={() => void updateQty(item.id, Number(item.quantity) + 1)}
                        />
                        <Pressable
                          accessibilityRole="button"
                          disabled={busy}
                          onPress={() => void removeItem(item.id)}
                          hitSlop={8}
                          style={styles.removeBtn}
                        >
                          <Text style={styles.removeLink}>Remove</Text>
                        </Pressable>
                      </View>
                    </View>
                    <Text style={styles.cartLineTotal}>
                      {formatMoney(Number(product.sellingPrice) * Number(item.quantity))}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>

          <View style={styles.summaryCard}>
            <View style={styles.summaryLine}>
              <Text style={styles.summaryKey}>Subtotal ({cartCount} items)</Text>
              <Text style={styles.summaryVal}>{formatMoney(cartSubtotal)}</Text>
            </View>
            <View style={styles.summaryLine}>
              <Text style={styles.summaryKey}>Delivery & fees</Text>
              <Text style={styles.summaryMuted}>Confirmed at checkout</Text>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryLine}>
              <Text style={styles.totalKey}>Estimated total</Text>
              <Text style={styles.totalVal}>{formatMoney(cartSubtotal)}</Text>
            </View>
            <Text style={styles.summaryNote}>
              Final prices and stock availability are verified by the server when placing your
              order.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => requireAuthOrNavigate('checkout')}
              style={({ pressed }) => [styles.primaryBtn, pressed && styles.primaryBtnPressed]}
            >
              <Text style={styles.primaryBtnText}>
                {livePublicMode && !liveAuthMode
                  ? 'Verify phone to checkout'
                  : 'Continue to checkout'}
              </Text>
            </Pressable>
          </View>
        </>
      )}
      {liveAuthMode ? (
        <View style={styles.summaryCard}>
          <Text style={styles.choiceTitle}>Saved lists</Text>
          <Text style={styles.summaryNote}>Create a reusable list for this branch.</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={savedListName}
              onChangeText={setSavedListName}
              placeholder="Weekly groceries"
              placeholderTextColor={colors.inkMuted}
            />
            <Pressable
              accessibilityRole="button"
              disabled={busy || !savedListName.trim()}
              onPress={() => void handleCreateSavedList()}
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryBtnText}>Create</Text>
            </Pressable>
          </View>
          {savedLists.map((list) => (
            <View key={list.id} style={styles.summaryLine}>
              <View>
                <Text style={styles.choiceTitle}>{list.name}</Text>
                <Text style={styles.summaryNote}>{list.items.length} items</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void handleAddSavedListToCart(list.id)}
                style={styles.secondaryBtn}
              >
                <Text style={styles.secondaryBtnText}>Add to cart</Text>
              </Pressable>
            </View>
          ))}
          {savedLists.length === 0 ? (
            <Text style={styles.summaryNote}>No saved lists yet.</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );

  const renderAuth = () => (
    <View style={styles.stack}>
      <Pressable
        accessibilityRole="button"
        onPress={() => setScreen(authBackScreen)}
        style={styles.backRow}
      >
        <ChevronIcon color={colors.ink} size={16} direction="left" />
        <Text style={styles.backLabel}>Back</Text>
      </Pressable>

      <Text style={styles.pageTitle}>Sign in to continue</Text>
      <Text style={styles.emptyBodyLeft}>
        Verify your phone number to place orders, track live updates, and receive notifications.
      </Text>

      <View style={styles.segmentRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: authMode === 'otp' }}
          onPress={() => {
            setAuthMode('otp');
            setError(null);
          }}
          style={[styles.segmentBtn, authMode === 'otp' && styles.segmentBtnActive]}
        >
          <Text style={[styles.segmentText, authMode === 'otp' && styles.segmentTextActive]}>
            Phone OTP
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: authMode === 'password' }}
          onPress={() => {
            setAuthMode('password');
            setError(null);
          }}
          style={[styles.segmentBtn, authMode === 'password' && styles.segmentBtnActive]}
        >
          <Text style={[styles.segmentText, authMode === 'password' && styles.segmentTextActive]}>
            Email sign-in
          </Text>
        </Pressable>
      </View>

      <View style={styles.summaryCard}>
        {authMode === 'otp' ? (
          <>
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Phone number</Text>
              <TextInput
                value={phoneInput}
                onChangeText={(next) => {
                  setPhoneInput(next);
                  if (otpSent) {
                    setOtpSent(false);
                    setOtpCode('');
                    setOtpDevHint(null);
                    setOtpCooldown(0);
                    setNotice(null);
                  }
                }}
                keyboardType="phone-pad"
                placeholder="+8801712345678"
                placeholderTextColor={colors.inkMuted}
                accessibilityLabel="Phone number"
                style={styles.input}
              />
            </View>
            {otpSent && (
              <>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>6-digit verification code</Text>
                  <TextInput
                    value={otpCode}
                    onChangeText={(text) => setOtpCode(text.replace(/[^0-9]/g, '').slice(0, 6))}
                    keyboardType="number-pad"
                    placeholder="123456"
                    placeholderTextColor={colors.inkMuted}
                    accessibilityLabel="Six digit verification code"
                    style={[styles.input, tabular, styles.codeInput]}
                  />
                </View>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Name (optional for new accounts)</Text>
                  <TextInput
                    value={otpDisplayName}
                    onChangeText={setOtpDisplayName}
                    placeholder="Your name"
                    placeholderTextColor={colors.inkMuted}
                    style={styles.input}
                  />
                </View>
                {otpDevHint ? (
                  <View style={styles.noticeBanner}>
                    <Text style={styles.noticeText}>Dev verification code: {otpDevHint}</Text>
                  </View>
                ) : null}
              </>
            )}
            {otpSent ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy || otpCode.length !== 6}
                  onPress={() => void handleVerifyOtp()}
                  style={[styles.primaryBtn, (busy || otpCode.length !== 6) && styles.btnDisabled]}
                >
                  <Text style={styles.primaryBtnText}>
                    {busy ? 'Verifying…' : 'Verify and continue'}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy || otpCooldown > 0}
                  onPress={() => void handleSendOtp()}
                  style={[styles.secondaryBtn, (busy || otpCooldown > 0) && styles.btnDisabled]}
                >
                  <Text style={styles.secondaryBtnText}>
                    {otpCooldown > 0 ? `Resend in ${otpCooldown}s` : 'Resend code'}
                  </Text>
                </Pressable>
              </>
            ) : (
              <Pressable
                accessibilityRole="button"
                disabled={busy || otpCooldown > 0}
                onPress={() => void handleSendOtp()}
                style={[styles.primaryBtn, (busy || otpCooldown > 0) && styles.btnDisabled]}
              >
                <Text style={styles.primaryBtnText}>
                  {busy ? 'Sending…' : otpCooldown > 0 ? `Wait ${otpCooldown}s` : 'Send OTP code'}
                </Text>
              </Pressable>
            )}
          </>
        ) : (
          <>
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Email</Text>
              <TextInput
                value={emailInput}
                onChangeText={setEmailInput}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="you@example.com"
                placeholderTextColor={colors.inkMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Password</Text>
              <TextInput
                value={passwordInput}
                onChangeText={setPasswordInput}
                secureTextEntry
                placeholder="Password"
                placeholderTextColor={colors.inkMuted}
                style={styles.input}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handlePasswordLogin()}
              style={[styles.primaryBtn, busy && styles.btnDisabled]}
            >
              <Text style={styles.primaryBtnText}>{busy ? 'Signing in…' : 'Sign in'}</Text>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );

  const renderCheckout = () => {
    const activeSubtotal = quote ? quote.subtotalMinor : cartSubtotal;
    const activeTotal = quote ? quote.totalMinor : cartSubtotal;
    const currency = quote?.currency ?? 'BDT';

    return (
      <View style={styles.stack}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setScreen('cart')}
          style={styles.backRow}
        >
          <ChevronIcon color={colors.ink} size={16} direction="left" />
          <Text style={styles.backLabel}>Back to cart</Text>
        </Pressable>

        <Text style={styles.pageTitle}>Checkout</Text>
        {sessionUser ? (
          <Text style={styles.orderMeta}>
            Ordering as {sessionUser.displayName}
            {sessionUser.phone ? ` · ${sessionUser.phone}` : ''}
          </Text>
        ) : null}

        <View style={styles.sectionBlock}>
          <Text style={styles.fieldLabel}>Fulfillment method</Text>
          <View style={styles.choiceRow}>
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: fulfillment === 'pickup' }}
              onPress={() => setFulfillment('pickup')}
              style={[styles.choiceCard, fulfillment === 'pickup' && styles.choiceCardSelected]}
            >
              <BagIcon
                color={fulfillment === 'pickup' ? colors.primary : colors.inkMuted}
                size={18}
              />
              <Text style={styles.choiceTitle}>Pickup</Text>
              <Text style={styles.choiceSub}>Collect at {branchName}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: fulfillment === 'delivery' }}
              onPress={() => setFulfillment('delivery')}
              style={[styles.choiceCard, fulfillment === 'delivery' && styles.choiceCardSelected]}
            >
              <TruckIcon
                color={fulfillment === 'delivery' ? colors.primary : colors.inkMuted}
                size={18}
              />
              <Text style={styles.choiceTitle}>Delivery</Text>
              <Text style={styles.choiceSub}>Delivered to your door</Text>
            </Pressable>
          </View>
        </View>

        {sandboxPaymentEnabled ? (
          <View style={styles.sectionBlock}>
            <Text style={styles.fieldLabel}>Payment method</Text>
            <View style={styles.choiceRow}>
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: !sandboxPaymentSelected }}
                onPress={() => setSandboxPaymentSelected(false)}
                style={[styles.choiceCard, !sandboxPaymentSelected && styles.choiceCardSelected]}
              >
                <Text style={styles.choiceTitle}>
                  {fulfillment === 'pickup' ? 'Pay at pickup' : 'Cash on delivery'}
                </Text>
                <Text style={styles.choiceSub}>Pay when you collect or receive your order.</Text>
              </Pressable>
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: sandboxPaymentSelected }}
                onPress={() => setSandboxPaymentSelected(true)}
                style={[styles.choiceCard, sandboxPaymentSelected && styles.choiceCardSelected]}
              >
                <Text style={styles.choiceTitle}>SSLCommerz sandbox</Text>
                <Text style={styles.choiceSub}>
                  Developer testing only. No real payment is collected.
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <View style={styles.sectionBlock}>
          <Text style={styles.fieldLabel}>Notes for the store (optional)</Text>
          <TextInput
            value={orderNotes}
            onChangeText={setOrderNotes}
            placeholder="Gate code, packing preference, or timing note"
            placeholderTextColor={colors.inkMuted}
            maxLength={500}
            multiline
            style={styles.notesInput}
          />
        </View>

        <View style={styles.receiptCard}>
          <View style={styles.receiptNotchLeft} />
          <View style={styles.receiptNotchRight} />
          <View style={styles.receiptHead}>
            <Text style={styles.receiptBrand}>SuperShop</Text>
            <Text style={styles.receiptMeta}>
              {branchName} · {fulfillment === 'pickup' ? 'Pickup' : 'Delivery'}
            </Text>
          </View>
          <View style={styles.receiptItems}>
            {cartProducts.map(({ item, product }) => (
              <View key={item.id} style={styles.receiptItemRow}>
                <View style={{ flex: 1, gap: 1 }}>
                  <Text style={styles.cartName}>{product.name}</Text>
                  <Text style={styles.cartUnit}>
                    {Number(item.quantity)} × {formatMoney(product.sellingPrice, currency)}
                  </Text>
                </View>
                <Text style={styles.summaryVal}>
                  {formatMoney(Number(product.sellingPrice) * Number(item.quantity), currency)}
                </Text>
              </View>
            ))}
          </View>
          <View style={styles.receiptDashedRule} />
          <View style={styles.summaryLine}>
            <Text style={styles.summaryKey}>Payment method</Text>
            <Text style={styles.summaryVal}>
              {sandboxPaymentSelected
                ? 'SSLCommerz sandbox (test only)'
                : fulfillment === 'pickup'
                  ? 'Pay at pickup'
                  : 'Cash on delivery'}
            </Text>
          </View>
          <View style={styles.summaryLine}>
            <Text style={styles.summaryKey}>Subtotal</Text>
            <Text style={styles.summaryVal}>{formatMoney(activeSubtotal, currency)}</Text>
          </View>
          {quote ? (
            <>
              <View style={styles.summaryLine}>
                <Text style={styles.summaryKey}>Delivery fee</Text>
                <Text style={styles.summaryVal}>
                  {formatMoney(quote.deliveryFeeMinor, currency)}
                </Text>
              </View>
              {quote.discountMinor > 0 && (
                <View style={styles.summaryLine}>
                  <Text style={styles.summaryKey}>Discount</Text>
                  <Text style={styles.summaryVal}>
                    -{formatMoney(quote.discountMinor, currency)}
                  </Text>
                </View>
              )}
              {quote.taxMinor > 0 && (
                <View style={styles.summaryLine}>
                  <Text style={styles.summaryKey}>Tax</Text>
                  <Text style={styles.summaryVal}>{formatMoney(quote.taxMinor, currency)}</Text>
                </View>
              )}
            </>
          ) : null}
          {quoteLoading && (
            <View style={styles.inlineLoading}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.summaryMuted}>Verifying latest server prices…</Text>
            </View>
          )}
          {quoteError ? (
            <View style={styles.quoteErrorBox}>
              <Text style={styles.errorText}>{quoteError}</Text>
              <Pressable accessibilityRole="button" onPress={() => void loadQuote()}>
                <Text style={styles.retryLink}>Retry quote</Text>
              </Pressable>
            </View>
          ) : null}
          <View style={styles.receiptDoubleRule} />
          <View style={styles.summaryLine}>
            <Text style={styles.totalKey}>Total</Text>
            <Text style={styles.totalVal}>{formatMoney(activeTotal, currency)}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={busy || !cartProducts.length || quoteLoading || Boolean(quoteError)}
            onPress={() => void placeOrder()}
            style={({ pressed }) => [
              styles.primaryBtn,
              pressed && styles.primaryBtnPressed,
              (busy || quoteLoading || Boolean(quoteError)) && styles.btnDisabled,
            ]}
          >
            <Text style={styles.primaryBtnText}>{busy ? 'Placing order…' : 'Place order'}</Text>
          </Pressable>
          <Text style={styles.receiptFoot}>Server-verified prices · No hidden charges</Text>
        </View>
      </View>
    );
  };

  const renderOrders = () => (
    <View style={styles.stack}>
      <View style={styles.titleRow}>
        <Text style={styles.pageTitle}>Orders</Text>
        <View style={styles.titleActions}>
          {liveAuthMode ? (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleSignOut()}
              style={styles.textActionBtn}
            >
              <Text style={styles.textActionLabel}>Sign out</Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh orders"
            onPress={() => void refreshOrdersAndAlerts()}
            style={styles.iconButton}
          >
            <RefreshIcon color={colors.ink} size={18} />
          </Pressable>
        </View>
      </View>

      {livePublicMode && !liveAuthMode ? (
        <View style={styles.emptyCard}>
          <ClockIcon color={colors.borderStrong} size={28} />
          <Text style={styles.emptyTitle}>Sign in to view your orders</Text>
          <Text style={styles.emptyBody}>
            Verify your phone number or sign in with email to track order progress and history.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => requireAuthOrNavigate('orders')}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>Sign in</Text>
          </Pressable>
        </View>
      ) : ordersError && orders.length === 0 ? (
        <View style={styles.emptyCard}>
          <ClockIcon color={colors.borderStrong} size={28} />
          <Text style={styles.emptyTitle}>Could not load orders</Text>
          <Text style={styles.emptyBody}>{ordersError}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void refreshOrdersAndAlerts()}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>Retry</Text>
          </Pressable>
        </View>
      ) : orders.length === 0 ? (
        <View style={styles.emptyCard}>
          <ClockIcon color={colors.borderStrong} size={28} />
          <Text style={styles.emptyTitle}>No orders yet</Text>
          <Text style={styles.emptyBody}>
            Once you place an order, you can track its preparation and handover timeline here.
          </Text>
        </View>
      ) : (
        orders.map((order) => (
          <Pressable
            key={order.id}
            accessibilityRole="button"
            accessibilityLabel={`View order ${order.orderNumber}`}
            onPress={() => void openOrderDetail(order.id)}
            style={styles.orderCard}
          >
            <View style={styles.orderTop}>
              <View>
                <Text style={styles.orderNumber}>#{order.orderNumber}</Text>
                <Text style={styles.orderMeta}>
                  {formatRelativeTime(order.createdAt)} ·{' '}
                  {order.fulfillmentMethod === 'pickup' ? 'Pickup' : 'Delivery'}
                </Text>
              </View>
              <StatusBadge status={order.status} />
            </View>

            <OrderTimeline status={order.status} fulfillmentMethod={order.fulfillmentMethod} />

            <View style={styles.orderBottom}>
              <Text style={styles.orderPayment}>
                {formatPaymentLabel(
                  order.paymentStatus,
                  order.paymentMethod,
                  order.fulfillmentMethod,
                )}
              </Text>
              <View style={styles.orderTotalRow}>
                <Text style={styles.orderTotal}>
                  {formatMoney(order.totalMinor, order.currency)}
                </Text>
                <ChevronIcon color={colors.inkMuted} size={14} direction="right" />
              </View>
            </View>
          </Pressable>
        ))
      )}
    </View>
  );

  const renderOrderDetail = () => (
    <View style={styles.stack}>
      <Pressable
        accessibilityRole="button"
        onPress={() => setScreen('orders')}
        style={styles.backRow}
      >
        <ChevronIcon color={colors.ink} size={16} direction="left" />
        <Text style={styles.backLabel}>Back to orders</Text>
      </Pressable>

      {busy && !selectedOrderDetail ? (
        <View style={styles.emptyCard}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.emptyBody}>Loading order timeline…</Text>
        </View>
      ) : !selectedOrderDetail ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>Order unavailable</Text>
          <Text style={styles.emptyBody}>
            {orderDetailError ?? 'We could not load details for this order.'}
          </Text>
          {liveAuthMode && lastOrderDetailId ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void openOrderDetail(lastOrderDetailId)}
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryBtnText}>Retry</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <>
          <View style={styles.orderCard}>
            <View style={styles.orderTop}>
              <View>
                <Text style={styles.pageTitle}>#{selectedOrderDetail.order.orderNumber}</Text>
                <Text style={styles.orderMeta}>
                  {new Date(selectedOrderDetail.order.createdAt).toLocaleString()} ·{' '}
                  {selectedOrderDetail.order.fulfillmentMethod === 'pickup' ? 'Pickup' : 'Delivery'}
                </Text>
              </View>
              <StatusBadge status={selectedOrderDetail.order.status} />
            </View>

            {selectedOrderDetail.order.handoverReady ? (
              <View style={styles.handoverBanner}>
                <Text style={styles.handoverTitle}>Handover ticket ready</Text>
                <Text style={styles.handoverBody}>
                  Share the one-time 6-digit code provided by branch staff to complete handover.
                  {selectedOrderDetail.order.handoverCodeExpiresAt
                    ? ` Code expires at ${new Date(
                        selectedOrderDetail.order.handoverCodeExpiresAt,
                      ).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
                    : ''}
                </Text>
              </View>
            ) : null}

            <OrderTimeline
              status={selectedOrderDetail.order.status}
              fulfillmentMethod={selectedOrderDetail.order.fulfillmentMethod}
              history={selectedOrderDetail.history}
            />
          </View>

          {selectedOrderDetail.branch ? (
            <View style={styles.summaryCard}>
              <Text style={styles.fieldLabel}>Branch</Text>
              <Text style={styles.choiceTitle}>
                {selectedOrderDetail.branch.name} ({selectedOrderDetail.branch.code})
              </Text>
              <Text style={styles.orderMeta}>{selectedOrderDetail.branch.address}</Text>
            </View>
          ) : null}

          <View style={styles.receiptCard}>
            <View style={styles.receiptNotchLeft} />
            <View style={styles.receiptNotchRight} />
            <View style={styles.receiptHead}>
              <Text style={styles.receiptBrand}>SuperShop</Text>
              <Text style={styles.receiptMeta}>
                Receipt #{selectedOrderDetail.order.orderNumber} ·{' '}
                {new Date(selectedOrderDetail.order.createdAt).toLocaleDateString()}
              </Text>
            </View>
            {selectedOrderDetail.items.length > 0 ? (
              <View style={styles.receiptItems}>
                {selectedOrderDetail.items.map((item) => (
                  <View key={item.id} style={styles.receiptItemRow}>
                    <View style={{ flex: 1, gap: 1 }}>
                      <Text style={styles.cartName}>{item.productName}</Text>
                      <Text style={styles.cartUnit}>
                        {Number(item.quantity)} ×{' '}
                        {formatMoney(item.unitPriceMinor, selectedOrderDetail.order.currency)}
                        {item.variantName ? ` · ${item.variantName}` : ''}
                      </Text>
                    </View>
                    <Text style={styles.cartLineTotal}>
                      {formatMoney(item.lineTotalMinor, selectedOrderDetail.order.currency)}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
            <View style={styles.receiptDashedRule} />
            <View style={styles.summaryLine}>
              <Text style={styles.summaryKey}>Payment</Text>
              <Text style={styles.summaryVal}>
                {formatPaymentLabel(
                  selectedOrderDetail.order.paymentStatus,
                  selectedOrderDetail.order.paymentMethod,
                  selectedOrderDetail.order.fulfillmentMethod,
                )}
              </Text>
            </View>
            {selectedOrderDetail.order.subtotalMinor !== undefined ? (
              <View style={styles.summaryLine}>
                <Text style={styles.summaryKey}>Subtotal</Text>
                <Text style={styles.summaryVal}>
                  {formatMoney(
                    selectedOrderDetail.order.subtotalMinor,
                    selectedOrderDetail.order.currency,
                  )}
                </Text>
              </View>
            ) : null}
            {selectedOrderDetail.order.deliveryFeeMinor !== undefined ? (
              <View style={styles.summaryLine}>
                <Text style={styles.summaryKey}>Delivery fee</Text>
                <Text style={styles.summaryVal}>
                  {formatMoney(
                    selectedOrderDetail.order.deliveryFeeMinor,
                    selectedOrderDetail.order.currency,
                  )}
                </Text>
              </View>
            ) : null}
            {selectedOrderDetail.order.discountMinor ? (
              <View style={styles.summaryLine}>
                <Text style={styles.summaryKey}>Discount</Text>
                <Text style={styles.summaryVal}>
                  -
                  {formatMoney(
                    selectedOrderDetail.order.discountMinor,
                    selectedOrderDetail.order.currency,
                  )}
                </Text>
              </View>
            ) : null}
            {selectedOrderDetail.order.taxMinor ? (
              <View style={styles.summaryLine}>
                <Text style={styles.summaryKey}>Tax</Text>
                <Text style={styles.summaryVal}>
                  {formatMoney(
                    selectedOrderDetail.order.taxMinor,
                    selectedOrderDetail.order.currency,
                  )}
                </Text>
              </View>
            ) : null}
            <View style={styles.receiptDoubleRule} />
            <View style={styles.summaryLine}>
              <Text style={styles.totalKey}>Total</Text>
              <Text style={styles.totalVal}>
                {formatMoney(
                  selectedOrderDetail.order.totalMinor,
                  selectedOrderDetail.order.currency,
                )}
              </Text>
            </View>
            {selectedOrderDetail.order.notes ? (
              <Text style={styles.summaryNote}>Note: {selectedOrderDetail.order.notes}</Text>
            ) : null}
            <Text style={styles.receiptFoot}>
              Keep this receipt for pickup or delivery handover.
            </Text>
          </View>
          {livePublicMode || liveAuthMode ? (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleReorder(selectedOrderDetail.order.id)}
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryBtnText}>{busy ? 'Adding items…' : 'Reorder'}</Text>
            </Pressable>
          ) : null}
        </>
      )}
    </View>
  );

  const renderNotifications = () => {
    const visibleNotifs =
      notifFilter === 'unread' ? notifications.filter((n) => !n.readAt) : notifications;

    return (
      <View style={styles.stack}>
        <View style={styles.titleRow}>
          <Text style={styles.pageTitle}>Alerts</Text>
          <View style={styles.titleActions}>
            {unreadCount > 0 && (!livePublicMode || liveAuthMode) ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void handleMarkAllRead()}
                style={styles.textActionBtn}
              >
                <Text style={styles.textActionLabel}>Mark all read</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh alerts"
              onPress={() => void refreshOrdersAndAlerts()}
              style={styles.iconButton}
            >
              <RefreshIcon color={colors.ink} size={18} />
            </Pressable>
          </View>
        </View>

        {livePublicMode && !liveAuthMode ? (
          <View style={styles.emptyCard}>
            <BellIcon color={colors.borderStrong} size={28} />
            <Text style={styles.emptyTitle}>Sign in for order alerts</Text>
            <Text style={styles.emptyBody}>
              Receive instant status updates when your order is confirmed, packed, ready, or
              dispatched.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => requireAuthOrNavigate('notifications')}
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryBtnText}>Sign in</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.segmentRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: notifFilter === 'all' }}
                onPress={() => setNotifFilter('all')}
                style={[styles.segmentBtn, notifFilter === 'all' && styles.segmentBtnActive]}
              >
                <Text
                  style={[styles.segmentText, notifFilter === 'all' && styles.segmentTextActive]}
                >
                  All ({notifications.length})
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: notifFilter === 'unread' }}
                onPress={() => setNotifFilter('unread')}
                style={[styles.segmentBtn, notifFilter === 'unread' && styles.segmentBtnActive]}
              >
                <Text
                  style={[styles.segmentText, notifFilter === 'unread' && styles.segmentTextActive]}
                >
                  Unread ({unreadCount})
                </Text>
              </Pressable>
            </View>

            {ordersError && notifications.length === 0 ? (
              <View style={styles.emptyCard}>
                <BellIcon color={colors.borderStrong} size={28} />
                <Text style={styles.emptyTitle}>Could not load alerts</Text>
                <Text style={styles.emptyBody}>{ordersError}</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void refreshOrdersAndAlerts()}
                  style={styles.primaryBtn}
                >
                  <Text style={styles.primaryBtnText}>Retry</Text>
                </Pressable>
              </View>
            ) : visibleNotifs.length === 0 ? (
              <View style={styles.emptyCard}>
                <BellIcon color={colors.borderStrong} size={28} />
                <Text style={styles.emptyTitle}>
                  {notifFilter === 'unread' ? 'All caught up' : 'No alerts yet'}
                </Text>
                <Text style={styles.emptyBody}>
                  {notifFilter === 'unread'
                    ? 'You have no unread order updates right now.'
                    : 'Updates for your placed orders will appear here.'}
                </Text>
              </View>
            ) : (
              groupByDayBucket(visibleNotifs).map((group) => (
                <View key={group.label} style={styles.alertGroup}>
                  <Text style={styles.alertGroupLabel}>{group.label}</Text>
                  <View style={styles.listCard}>
                    {group.items.map((item, idx) => {
                      const isUnread = !item.readAt;
                      return (
                        <View key={item.id}>
                          {idx > 0 && <View style={styles.rowDivider} />}
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`${isUnread ? 'Unread: ' : ''}${item.title}`}
                            onPress={() => void handleOpenNotification(item)}
                            style={styles.notifRow}
                          >
                            <View style={[styles.notifDot, isUnread && styles.notifDotActive]} />
                            <View style={styles.notifBodyWrap}>
                              <View style={styles.notifHeader}>
                                <Text
                                  style={[styles.notifTitle, isUnread && styles.notifTitleUnread]}
                                >
                                  {item.title}
                                </Text>
                                <Text style={styles.notifTime}>
                                  {formatRelativeTime(item.createdAt)}
                                </Text>
                              </View>
                              <Text style={styles.notifBody}>{item.body}</Text>
                            </View>
                          </Pressable>
                        </View>
                      );
                    })}
                  </View>
                </View>
              ))
            )}
          </>
        )}
      </View>
    );
  };

  const renderSuccess = () => (
    <View style={styles.successWrap}>
      <View style={styles.successIconWrap}>
        <CheckIcon color={colors.greenText} size={28} />
      </View>
      <Text style={styles.pageTitle}>Order received</Text>
      {lastOrderNumber && <Text style={styles.successNumber}>#{lastOrderNumber}</Text>}
      <Text style={styles.successBody}>
        Your order has been sent to {branchName} and is waiting for store confirmation.
      </Text>
      <View style={styles.successActions}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (lastOrderId) {
              void openOrderDetail(lastOrderId);
            } else {
              setScreen('orders');
            }
          }}
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryBtnText}>Track order</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => setScreen('home')}
          style={styles.secondaryBtn}
        >
          <Text style={styles.secondaryBtnText}>Continue shopping</Text>
        </Pressable>
      </View>
    </View>
  );

  const showMiniCart = screen === 'home' && cartCount > 0;
  const activeTab =
    screen === 'orders' || screen === 'orderDetail' || screen === 'success'
      ? 'orders'
      : screen === 'cart' || screen === 'checkout' || screen === 'auth'
        ? 'cart'
        : screen === 'notifications'
          ? 'notifications'
          : 'home';

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.canvas} />
      <View style={styles.shell}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.logoMark}>
              <Text style={styles.logoGlyph}>S</Text>
            </View>
            <View>
              <Text style={styles.brandName}>SuperShop</Text>
              <View style={styles.branchRow}>
                <Text style={styles.branchLabel}>{branchName}</Text>
                {!livePublicMode && (
                  <View style={styles.demoPill}>
                    <Text style={styles.demoPillText}>Demo</Text>
                  </View>
                )}
              </View>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open cart with ${cartCount} items`}
            onPress={() => setScreen('cart')}
            style={styles.headerCartBtn}
          >
            <BagIcon color={colors.ink} size={18} />
            {cartCount > 0 && (
              <View style={styles.cartBadge}>
                <Text style={styles.cartBadgeText}>{cartCount}</Text>
              </View>
            )}
          </Pressable>
        </View>

        {error && (
          <View style={styles.errorBanner} accessibilityLiveRegion="assertive">
            <Text style={styles.errorText}>{error}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss error"
              hitSlop={8}
              onPress={() => setError(null)}
            >
              <CloseIcon color={colors.redText} size={14} />
            </Pressable>
          </View>
        )}

        {notice && (
          <View style={styles.noticeBanner} accessibilityLiveRegion="polite">
            <Text style={styles.noticeText}>{notice}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss notice"
              hitSlop={8}
              onPress={() => setNotice(null)}
            >
              <CloseIcon color={colors.primary} size={14} />
            </Pressable>
          </View>
        )}

        <ScrollView
          contentContainerStyle={[styles.scrollContent, showMiniCart && { paddingBottom: 112 }]}
          keyboardShouldPersistTaps="handled"
        >
          {busy && screen === 'home' && (
            <ActivityIndicator color={colors.primary} style={styles.loader} />
          )}
          {screen === 'cart'
            ? renderCart()
            : screen === 'auth'
              ? renderAuth()
              : screen === 'orders'
                ? renderOrders()
                : screen === 'orderDetail'
                  ? renderOrderDetail()
                  : screen === 'notifications'
                    ? renderNotifications()
                    : screen === 'product' && selectedProduct
                      ? renderProductDetail(selectedProduct)
                      : screen === 'checkout'
                        ? renderCheckout()
                        : screen === 'success'
                          ? renderSuccess()
                          : renderHome()}
        </ScrollView>

        {screen === 'home' && activeOrder && (!livePublicMode || liveAuthMode) && (
          <View style={styles.livePillOuter}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Active order ${activeOrder.orderNumber}, ${formatStatusLabel(activeOrder.status)}. View timeline`}
              onPress={() => void openOrderDetail(activeOrder.id)}
              style={styles.livePill}
            >
              <View style={styles.livePillLeft}>
                <View style={styles.livePillDot} />
                <Text style={styles.livePillCopy} numberOfLines={1}>
                  #{activeOrder.orderNumber} · {formatStatusLabel(activeOrder.status)}
                </Text>
              </View>
              <View style={styles.miniCartCta}>
                <Text style={styles.livePillCta}>Track</Text>
                <ChevronIcon color="#CFCBC2" size={13} direction="right" />
              </View>
            </Pressable>
          </View>
        )}

        {showMiniCart && (
          <View style={styles.miniCartOuter}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setScreen('cart')}
              style={({ pressed }) => [styles.miniCartBar, pressed && styles.primaryBtnPressed]}
            >
              <View>
                <Text style={styles.miniCartCount}>
                  {cartCount} {cartCount === 1 ? 'item' : 'items'}
                </Text>
                <Text style={styles.miniCartTotal}>{formatMoney(cartSubtotal)}</Text>
              </View>
              <View style={styles.miniCartCta}>
                <Text style={styles.miniCartCtaText}>View cart</Text>
                <ChevronIcon color={colors.white} size={14} direction="right" />
              </View>
            </Pressable>
          </View>
        )}

        <View style={styles.tabBar} accessibilityRole="tablist">
          {(
            [
              { id: 'home', label: 'Shop', Icon: ShopTabIcon, badge: 0 },
              { id: 'cart', label: 'Cart', Icon: BagIcon, badge: cartCount },
              { id: 'orders', label: 'Orders', Icon: ClockIcon, badge: 0 },
              { id: 'notifications', label: 'Alerts', Icon: BellIcon, badge: unreadCount },
            ] as const
          ).map(({ id, label, Icon, badge }) => {
            const selected = activeTab === id;
            return (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityLabel={badge > 0 ? `${label}, ${badge}` : label}
                accessibilityState={{ selected }}
                onPress={() => setScreen(id)}
                style={styles.tabItem}
              >
                <View>
                  <Icon color={selected ? colors.primary : colors.inkMuted} size={20} />
                  {badge > 0 && (
                    <View style={styles.tabBadge}>
                      <Text style={styles.tabBadgeText}>{badge > 99 ? '99+' : badge}</Text>
                    </View>
                  )}
                </View>
                <Text style={[styles.tabLabel, selected && styles.tabLabelActive]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  shell: { flex: 1, maxWidth: 640, width: '100%', alignSelf: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.canvas,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  logoMark: {
    width: 34,
    height: 34,
    borderRadius: radius.xs,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoGlyph: {
    color: colors.canvas,
    fontSize: 19,
    fontFamily: displaySerif,
    fontWeight: '600',
  },
  brandName: {
    color: colors.ink,
    fontSize: 19,
    fontFamily: displaySerif,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  branchRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1 },
  branchLabel: { color: colors.inkMuted, fontSize: 12, fontWeight: '500' },
  demoPill: {
    backgroundColor: colors.amberBg,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  demoPillText: { color: colors.amberText, fontSize: 10, fontWeight: '700' },
  headerCartBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cartBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  cartBadgeText: { color: colors.white, fontSize: 10, fontWeight: '700', ...tabular },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    marginHorizontal: space.lg,
    marginTop: space.md,
    padding: space.md,
    borderRadius: radius.sm,
    backgroundColor: colors.redBg,
  },
  errorText: { flex: 1, color: colors.redText, fontSize: 13, fontWeight: '500' },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    marginHorizontal: space.lg,
    marginTop: space.md,
    padding: space.md,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
  },
  noticeText: { flex: 1, color: colors.primary, fontSize: 13, fontWeight: '500' },
  scrollContent: { padding: space.lg, paddingBottom: space.xxxl },
  loader: { marginBottom: space.md },
  catalogIntro: { gap: 2, marginBottom: space.md },
  catalogIntroTitle: {
    color: colors.ink,
    fontSize: 26,
    fontFamily: displaySerif,
    fontWeight: '500',
    letterSpacing: -0.5,
  },
  catalogIntroSub: { color: colors.inkMuted, fontSize: 13 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.md,
    minHeight: 44,
    marginBottom: space.md,
  },
  searchInput: { flex: 1, color: colors.ink, fontSize: 15, paddingVertical: 10 },
  iconHit: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  categoryRow: { gap: space.sm, paddingBottom: space.lg },
  categoryChip: {
    minHeight: 36,
    paddingHorizontal: space.md + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryChipActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  categoryText: { color: colors.inkSecondary, fontSize: 13, fontWeight: '600' },
  categoryTextActive: { color: colors.white },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: space.md,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 19,
    fontFamily: displaySerif,
    fontWeight: '500',
    letterSpacing: -0.3,
  },
  sectionCount: { color: colors.inkMuted, fontSize: 13, ...tabular },
  productGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: space.md,
  },
  productCard: {
    width: '48.2%',
    backgroundColor: colors.surface,
    borderRadius: radius.xs,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.sm + 2,
    justifyContent: 'space-between',
  },
  productMediaWrap: {
    aspectRatio: 1,
    width: '100%',
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSunken,
    overflow: 'hidden',
    marginBottom: space.sm,
  },
  imageFill: { width: '100%', height: '100%' },
  imageFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSunken,
  },
  discountBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: colors.terracotta,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 3,
  },
  discountText: { color: colors.white, fontSize: 10, fontWeight: '700', ...tabular },
  productMetaBlock: { gap: 2, marginBottom: space.sm },
  productName: { color: colors.ink, fontSize: 14, fontWeight: '600', lineHeight: 19 },
  productUnit: { color: colors.inkMuted, fontSize: 12 },
  productBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: 2,
  },
  priceStack: { flex: 1 },
  price: { color: colors.ink, fontSize: 13, fontWeight: '700', ...tabular },
  unitPriceHint: { color: colors.inkMuted, fontSize: 10, ...tabular },
  comparePrice: {
    color: colors.inkMuted,
    fontSize: 11,
    textDecorationLine: 'line-through',
    ...tabular,
  },
  addBtn: {
    minHeight: 36,
    minWidth: 52,
    paddingHorizontal: space.md,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnPressed: { backgroundColor: '#D6EBE4' },
  addBtnText: { color: colors.primary, fontSize: 13, fontWeight: '700' },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    height: 44,
    paddingHorizontal: 4,
    gap: 4,
  },
  stepperCompact: { height: 34, paddingHorizontal: 2, gap: 2 },
  stepperBtn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  stepperBtnCompact: { width: 26, height: 28 },
  stepperValue: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '700',
    minWidth: 20,
    textAlign: 'center',
    ...tabular,
  },
  stepperValueCompact: { fontSize: 13, minWidth: 16 },
  stack: { gap: space.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titleActions: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textActionBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.sm },
  textActionLabel: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  pageTitle: {
    color: colors.ink,
    fontSize: 25,
    fontFamily: displaySerif,
    fontWeight: '500',
    letterSpacing: -0.4,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    minHeight: 44,
  },
  backLabel: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  detailWrap: { gap: space.md },
  detailMediaCard: {
    aspectRatio: 1.1,
    width: '100%',
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSunken,
    overflow: 'hidden',
  },
  thumbRow: { flexDirection: 'row', gap: space.sm },
  thumbBox: {
    width: 60,
    height: 60,
    borderRadius: radius.sm,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: colors.surfaceSunken,
  },
  thumbBoxActive: { borderColor: colors.primary },
  detailInfo: { gap: space.xs },
  detailBrand: { color: colors.inkMuted, fontSize: 13, fontWeight: '500' },
  detailTitle: { color: colors.ink, fontSize: 24, fontWeight: '700', letterSpacing: -0.4 },
  detailPriceRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, marginTop: 4 },
  detailPrice: { color: colors.ink, fontSize: 20, fontWeight: '700', ...tabular },
  detailCompare: {
    color: colors.inkMuted,
    fontSize: 14,
    textDecorationLine: 'line-through',
    ...tabular,
  },
  detailDesc: { color: colors.inkSecondary, fontSize: 15, lineHeight: 22, marginTop: space.xs },
  detailActions: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  primaryBtn: {
    minHeight: 46,
    borderRadius: radius.sm,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  primaryBtnPressed: { backgroundColor: colors.primaryPressed },
  btnDisabled: { opacity: 0.45 },
  primaryBtnText: { color: colors.white, fontSize: 15, fontWeight: '600' },
  secondaryBtn: {
    minHeight: 44,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSunken,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  secondaryBtnText: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  listCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xs,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.lg,
  },
  receiptCard: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderRadius: radius.xs,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.lg,
    gap: space.md,
  },
  receiptNotchLeft: {
    position: 'absolute',
    left: -7,
    bottom: 54,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
  },
  receiptNotchRight: {
    position: 'absolute',
    right: -7,
    bottom: 54,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
  },
  receiptHead: {
    alignItems: 'center',
    paddingBottom: space.md,
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    gap: 2,
  },
  receiptBrand: {
    color: colors.ink,
    fontSize: 17,
    fontFamily: displaySerif,
    fontWeight: '600',
  },
  receiptMeta: { color: colors.inkMuted, fontSize: 12, ...tabular },
  receiptItems: { gap: space.sm },
  receiptItemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: space.md,
  },
  receiptDashedRule: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
  },
  receiptDoubleRule: {
    borderTopWidth: 2,
    borderBottomWidth: 1,
    borderColor: colors.borderStrong,
    height: 5,
  },
  receiptFoot: {
    color: colors.inkMuted,
    fontSize: 11,
    textAlign: 'center',
  },
  alertGroup: { gap: 6 },
  alertGroupLabel: { color: colors.inkMuted, fontSize: 12, fontWeight: '600', paddingLeft: 2 },
  livePillOuter: { paddingHorizontal: space.lg, paddingBottom: space.sm },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.ink,
    borderRadius: radius.pill,
    paddingHorizontal: space.lg,
    minHeight: 46,
    gap: space.md,
  },
  livePillLeft: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flex: 1 },
  livePillDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#52C7A4' },
  livePillCopy: { color: colors.canvas, fontSize: 13, fontWeight: '600', ...tabular },
  livePillCta: { color: '#CFCBC2', fontSize: 12, fontWeight: '600' },
  cardHeaderPad: { paddingTop: space.lg, paddingBottom: space.xs },
  rowDivider: { height: 1, backgroundColor: colors.surfaceSunken },
  cartRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  detailItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    paddingVertical: space.md,
  },
  cartThumb: {
    width: 60,
    height: 60,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSunken,
    overflow: 'hidden',
  },
  cartMeta: { flex: 1, gap: 2 },
  cartName: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  cartUnit: { color: colors.inkMuted, fontSize: 12, ...tabular },
  cartControlRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: 6 },
  removeBtn: { minHeight: 34, justifyContent: 'center' },
  removeLink: { color: colors.redText, fontSize: 12, fontWeight: '600' },
  cartLineTotal: { color: colors.ink, fontSize: 13, fontWeight: '700', ...tabular },
  summaryCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: space.lg,
    gap: space.md,
  },
  summaryLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryKey: { color: colors.inkSecondary, fontSize: 14 },
  summaryVal: { color: colors.ink, fontSize: 14, fontWeight: '600', ...tabular },
  summaryMuted: { color: colors.inkMuted, fontSize: 13 },
  summaryDivider: { height: 1, backgroundColor: colors.surfaceSunken },
  totalKey: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  totalVal: { color: colors.ink, fontSize: 17, fontWeight: '700', ...tabular },
  summaryNote: { color: colors.inkMuted, fontSize: 12, lineHeight: 17 },
  inlineLoading: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  quoteErrorBox: {
    backgroundColor: colors.redBg,
    borderRadius: radius.sm,
    padding: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  retryLink: { color: colors.primary, fontSize: 13, fontWeight: '700' },
  sectionBlock: { gap: space.sm },
  fieldGroup: { gap: space.xs },
  fieldLabel: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  input: {
    minHeight: 44,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
    paddingHorizontal: space.md,
    color: colors.ink,
    fontSize: 15,
  },
  codeInput: { fontSize: 20, fontWeight: '700', letterSpacing: 4, textAlign: 'center' },
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceSunken,
    borderRadius: radius.sm,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.sm - 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: { backgroundColor: colors.surface },
  segmentText: { color: colors.inkMuted, fontSize: 13, fontWeight: '600' },
  segmentTextActive: { color: colors.ink },
  choiceRow: { flexDirection: 'row', gap: space.sm },
  choiceCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    padding: space.lg,
    gap: 5,
  },
  choiceCardSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  choiceTitle: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  choiceSub: { color: colors.inkMuted, fontSize: 12, lineHeight: 17 },
  notesInput: {
    minHeight: 76,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: space.md,
    color: colors.ink,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  orderCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: space.lg,
    gap: space.md,
  },
  orderTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: space.sm,
  },
  orderNumber: { color: colors.ink, fontSize: 16, fontWeight: '700', ...tabular },
  orderMeta: { color: colors.inkMuted, fontSize: 12, marginTop: 2 },
  orderBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: space.sm,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceSunken,
  },
  orderPayment: { color: colors.inkMuted, fontSize: 12, fontWeight: '500' },
  orderTotalRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  orderTotal: { color: colors.ink, fontSize: 15, fontWeight: '700', ...tabular },
  handoverBanner: {
    backgroundColor: colors.blueBg,
    borderRadius: radius.xs,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#9CBBE6',
    padding: space.md,
    gap: 4,
  },
  handoverTitle: { color: colors.blueText, fontSize: 14, fontWeight: '700' },
  handoverBody: { color: colors.blueText, fontSize: 13, lineHeight: 18 },
  notifRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    paddingVertical: space.md,
  },
  notifDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'transparent',
    marginTop: 7,
  },
  notifDotActive: { backgroundColor: colors.primary },
  notifBodyWrap: { flex: 1, gap: 4 },
  notifHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: space.sm,
  },
  notifTitle: { flex: 1, color: colors.inkSecondary, fontSize: 14, fontWeight: '600' },
  notifTitleUnread: { color: colors.ink, fontWeight: '700' },
  notifTime: { color: colors.inkMuted, fontSize: 11, ...tabular },
  notifBody: { color: colors.inkMuted, fontSize: 13, lineHeight: 18 },
  successWrap: { alignItems: 'center', paddingTop: space.xxxl, gap: space.md },
  successIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.greenBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successNumber: { color: colors.primary, fontSize: 16, fontWeight: '700', ...tabular },
  successBody: {
    color: colors.inkSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 21,
    maxWidth: 300,
  },
  successActions: { width: '100%', gap: space.sm, marginTop: space.sm },
  emptyCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: space.xxl,
    alignItems: 'center',
    gap: space.sm,
  },
  emptyTitle: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  emptyBody: {
    color: colors.inkMuted,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 280,
  },
  emptyBodyLeft: { color: colors.inkMuted, fontSize: 14, lineHeight: 20 },
  miniCartOuter: {
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
    backgroundColor: 'transparent',
  },
  miniCartBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  miniCartCount: { color: '#D3EBE3', fontSize: 12, fontWeight: '600' },
  miniCartTotal: { color: colors.white, fontSize: 15, fontWeight: '700', ...tabular },
  miniCartCta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  miniCartCtaText: { color: colors.white, fontSize: 14, fontWeight: '700' },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingVertical: 6,
  },
  tabItem: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  tabBadge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  tabBadgeText: { color: colors.white, fontSize: 9, fontWeight: '700', ...tabular },
  tabLabel: { color: colors.inkMuted, fontSize: 11, fontWeight: '600' },
  tabLabelActive: { color: colors.primary },
});

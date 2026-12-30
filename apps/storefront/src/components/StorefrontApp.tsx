'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addCartItem,
  addSavedListToCart,
  createSavedList,
  fetchCart,
  fetchSavedLists,
  fetchCheckoutQuote,
  fetchNotifications,
  fetchOrderDetail,
  fetchOrders,
  fetchPaymentMethods,
  fetchPublicBranches,
  fetchPublicCatalog,
  fetchPublicCategories,
  fetchPublicStores,
  getStorefrontConfig,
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
} from '../lib/api';
import {
  createInitialDemoState,
  DEMO_BRANCHES,
  DEMO_CATEGORIES,
  DEMO_PRODUCTS,
  DEMO_STORE,
} from '../lib/demo-data';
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
} from '../lib/money';
import type {
  AuthUser,
  BranchInfo,
  Cart,
  CustomerNotification,
  Order,
  OrderDetail,
  Product,
  Quote,
  SavedList,
  StoreInfo,
} from '../lib/types';
import {
  BagIcon,
  BellIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  CloseIcon,
  MinusIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  ShopIcon,
  TruckIcon,
} from './Icons';
import { OrderTimeline, StatusBadge } from './StatusBadge';

type Screen =
  | 'home'
  | 'product'
  | 'cart'
  | 'auth'
  | 'checkout'
  | 'orders'
  | 'orderDetail'
  | 'notifications'
  | 'success';

type AuthMode = 'otp' | 'password';

function getProductImages(product: Product): string[] {
  if (product.images && product.images.length > 0) {
    return product.images.map((img) => img.imageUrl);
  }
  return product.imageUrl ? [product.imageUrl] : [];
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
    <div className={`stepper ${compact ? 'is-compact' : ''}`}>
      <button
        type="button"
        aria-label="Decrease quantity"
        disabled={disabled}
        onClick={onDecrement}
      >
        <MinusIcon size={13} />
      </button>
      <span className="tabular">{quantity}</span>
      <button
        type="button"
        aria-label="Increase quantity"
        disabled={disabled}
        onClick={onIncrement}
      >
        <PlusIcon size={13} />
      </button>
    </div>
  );
}

export function StorefrontApp() {
  const config = useMemo(() => getStorefrontConfig(), []);
  const liveMode = Boolean(config.apiBaseUrl);

  const initialDemo = useMemo(() => createInitialDemoState(), []);

  const [stores, setStores] = useState<StoreInfo[]>(liveMode ? [] : [DEMO_STORE]);
  const [activeStoreSlug, setActiveStoreSlug] = useState<string>(
    liveMode ? (config.defaultTenantSlug ?? '') : DEMO_STORE.slug,
  );
  const [branches, setBranches] = useState<BranchInfo[]>(liveMode ? [] : DEMO_BRANCHES);
  const [activeBranchId, setActiveBranchId] = useState<string>(
    liveMode ? (config.defaultBranchId ?? '') : (DEMO_BRANCHES[0]?.id ?? 'demo-branch'),
  );
  const [branchName, setBranchName] = useState<string>(
    liveMode ? 'Loading branch…' : (DEMO_BRANCHES[0]?.name ?? 'Demo branch'),
  );

  const [products, setProducts] = useState<Product[]>(liveMode ? [] : DEMO_PRODUCTS);
  const [apiCategories, setApiCategories] = useState<string[]>([]);
  const [cart, setCart] = useState<Cart>({
    id: liveMode ? null : 'demo-cart',
    branchId: activeBranchId || 'demo-branch',
    version: 1,
    items: [],
  });

  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [sessionUser, setSessionUser] = useState<AuthUser | null>(null);
  const authedLive = liveMode && Boolean(sessionToken);

  const [orders, setOrders] = useState<Order[]>(liveMode ? [] : initialDemo.orders);
  const [savedLists, setSavedLists] = useState<SavedList[]>([]);
  const [savedListName, setSavedListName] = useState('');
  const [demoOrderDetails, setDemoOrderDetails] = useState<Record<string, OrderDetail>>(
    initialDemo.orderDetails,
  );
  const [selectedOrderDetail, setSelectedOrderDetail] = useState<OrderDetail | null>(null);
  const [notifications, setNotifications] = useState<CustomerNotification[]>(
    liveMode ? [] : initialDemo.notifications,
  );
  const [unreadCount, setUnreadCount] = useState<number>(
    liveMode ? 0 : initialDemo.notifications.filter((n) => !n.readAt).length,
  );
  const [notifFilter, setNotifFilter] = useState<'all' | 'unread'>('all');
  const [focusedNotifIdx, setFocusedNotifIdx] = useState(0);

  const [screen, setScreen] = useState<Screen>('home');
  const [pendingAuthReturn, setPendingAuthReturn] = useState<Screen>('checkout');
  const [authBackScreen, setAuthBackScreen] = useState<Screen>('cart');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');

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

  // Auth inputs
  const [authMode, setAuthMode] = useState<AuthMode>('otp');
  const [phoneInput, setPhoneInput] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpDisplayName, setOtpDisplayName] = useState('');
  const [otpDevHint, setOtpDevHint] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');

  const activeStore = stores.find((s) => s.slug === activeStoreSlug) ?? stores[0] ?? DEMO_STORE;

  const loadStoresAndBranches = useCallback(async () => {
    if (!liveMode) return;
    setBusy(true);
    setCatalogError(null);
    try {
      const storeList = await fetchPublicStores(config);
      setStores(storeList);
      const chosenSlug =
        config.defaultTenantSlug && storeList.some((s) => s.slug === config.defaultTenantSlug)
          ? config.defaultTenantSlug
          : (storeList[0]?.slug ?? '');
      setActiveStoreSlug(chosenSlug);
      if (!chosenSlug) {
        setBranches([]);
        setProducts([]);
        setBranchName('No active stores');
        return;
      }
      const branchList = await fetchPublicBranches(config, chosenSlug);
      setBranches(branchList);
      const chosenBranch =
        config.defaultBranchId && branchList.some((b) => b.id === config.defaultBranchId)
          ? config.defaultBranchId
          : (branchList[0]?.id ?? '');
      setActiveBranchId(chosenBranch);
      if (!chosenBranch) {
        setProducts([]);
        setBranchName('No active branches');
      }
    } catch (reason: unknown) {
      setCatalogError(reason instanceof Error ? reason.message : 'Could not load stores.');
    } finally {
      setBusy(false);
    }
  }, [config, liveMode]);

  const loadCatalog = useCallback(
    async (slug: string, branchId: string) => {
      if (!liveMode || !slug || !branchId) return;
      setBusy(true);
      setCatalogError(null);
      try {
        const [catalog, cats] = await Promise.all([
          fetchPublicCatalog(config, slug, branchId),
          fetchPublicCategories(config, slug).catch(() => []),
        ]);
        setBranchName(catalog.branch.name);
        setProducts(catalog.items);
        const catNames = cats.map((c) => c.name);
        const prodCats = catalog.items
          .map((p) => p.category)
          .filter((c): c is string => Boolean(c));
        setApiCategories(Array.from(new Set([...catNames, ...prodCats])));
      } catch (reason: unknown) {
        setCatalogError(reason instanceof Error ? reason.message : 'Could not load catalog.');
      } finally {
        setBusy(false);
      }
    },
    [config, liveMode],
  );

  useEffect(() => {
    if (liveMode) {
      void loadStoresAndBranches();
    }
  }, [liveMode, loadStoresAndBranches]);

  useEffect(() => {
    if (liveMode && activeStoreSlug && activeBranchId) {
      void loadCatalog(activeStoreSlug, activeBranchId);
    }
  }, [liveMode, activeStoreSlug, activeBranchId, loadCatalog]);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = window.setTimeout(() => setOtpCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [otpCooldown]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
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
    window.history.replaceState({}, '', window.location.pathname);
  }, []);

  useEffect(() => {
    const count =
      notifFilter === 'unread'
        ? notifications.filter((n) => !n.readAt).length
        : notifications.length;
    setFocusedNotifIdx((idx) => (count === 0 ? 0 : Math.min(idx, count - 1)));
  }, [notifications, notifFilter]);

  useEffect(() => {
    if (!authedLive || !sessionToken || !activeStoreSlug) {
      setSandboxPaymentEnabled(false);
      setSandboxPaymentSelected(false);
      return;
    }
    void fetchPaymentMethods(config, activeStoreSlug, sessionToken)
      .then((result) => {
        setSandboxPaymentEnabled(result.sslcommerzSandboxEnabled);
        if (!result.sslcommerzSandboxEnabled) setSandboxPaymentSelected(false);
      })
      .catch((reason: unknown) => {
        setSandboxPaymentEnabled(false);
        setSandboxPaymentSelected(false);
        setError(reason instanceof Error ? reason.message : 'Could not load payment options.');
      });
  }, [activeStoreSlug, authedLive, config, sessionToken]);

  const refreshAuthedData = useCallback(
    async (tokenOverride?: string | null) => {
      const token = tokenOverride ?? sessionToken;
      if (!liveMode || !token || !activeStoreSlug) return;
      setBusy(true);
      setError(null);
      setOrdersError(null);
      try {
        const [currentOrders, currentNotifs, currentLists] = await Promise.all([
          fetchOrders(config, activeStoreSlug, token),
          fetchNotifications(config, activeStoreSlug, token),
          fetchSavedLists(config, activeStoreSlug, token),
        ]);
        setOrders(currentOrders);
        setNotifications(currentNotifs.items);
        setUnreadCount(currentNotifs.unreadCount);
        setSavedLists(currentLists);
      } catch (reason: unknown) {
        const message = reason instanceof Error ? reason.message : 'Could not refresh orders.';
        setOrdersError(message);
        setError(message);
      } finally {
        setBusy(false);
      }
    },
    [activeStoreSlug, config, liveMode, sessionToken],
  );

  const loadQuote = useCallback(async () => {
    if (!authedLive || !sessionToken || !activeStoreSlug || !cart.id || cart.items.length === 0) {
      setQuote(null);
      setQuoteError(null);
      return;
    }
    setQuoteLoading(true);
    setQuoteError(null);
    try {
      const next = await fetchCheckoutQuote(config, activeStoreSlug, sessionToken, {
        cartId: cart.id,
        expectedVersion: cart.version,
        fulfillmentMethod: fulfillment,
        pickupBranchId: fulfillment === 'pickup' ? cart.branchId : undefined,
      });
      setQuote(next);
    } catch (reason: unknown) {
      setQuote(null);
      setQuoteError(reason instanceof Error ? reason.message : 'Could not calculate quote.');
    } finally {
      setQuoteLoading(false);
    }
  }, [
    activeStoreSlug,
    authedLive,
    cart.branchId,
    cart.id,
    cart.items.length,
    cart.version,
    config,
    fulfillment,
    sessionToken,
  ]);

  useEffect(() => {
    if (screen === 'checkout' && authedLive) {
      void loadQuote();
    }
  }, [screen, authedLive, loadQuote]);

  const categories = liveMode
    ? apiCategories.length > 0
      ? ['All', ...apiCategories]
      : []
    : [...DEMO_CATEGORIES];

  const visibleProducts = products.filter((product) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      product.name.toLowerCase().includes(q) ||
      Boolean(product.brand?.toLowerCase().includes(q));
    const matchesCat =
      category === 'All' ||
      categories.length === 0 ||
      product.category === category ||
      Boolean(product.categories?.some((c) => c.name === category || c.slug === category));
    return matchesSearch && matchesCat;
  });

  const cartItemByProduct = useMemo(() => {
    const map = new Map<string, { id: string; quantity: number }>();
    for (const item of cart.items) {
      map.set(item.branchProductId, { id: item.id, quantity: Number(item.quantity) });
    }
    return map;
  }, [cart.items]);

  const cartCount = cart.items.reduce((sum, item) => sum + Number(item.quantity), 0);
  const cartProducts = cart.items
    .map((item) => ({
      item,
      product: products.find((p) => p.branchProductId === item.branchProductId),
    }))
    .filter((entry): entry is { item: typeof entry.item; product: Product } =>
      Boolean(entry.product),
    );
  const cartSubtotal = cartProducts.reduce(
    (sum, entry) => sum + entry.product.sellingPriceMinor * Number(entry.item.quantity),
    0,
  );

  const resetCheckoutKey = () => {
    checkoutKeyRef.current = null;
  };

  const handleBranchChange = async (nextBranchId: string) => {
    setActiveBranchId(nextBranchId);
    setSelectedProduct(null);
    setApiCategories([]);
    setCatalogError(null);
    setCategory('All');
    setSearch('');
    resetCheckoutKey();
    setQuote(null);
    setQuoteError(null);
    setError(null);
    if (authedLive && sessionToken && activeStoreSlug) {
      try {
        setCart(await fetchCart(config, activeStoreSlug, nextBranchId, sessionToken));
      } catch (reason: unknown) {
        setCart({ id: null, branchId: nextBranchId, version: 0, items: [] });
        setError(reason instanceof Error ? reason.message : 'Could not load cart for this branch.');
      }
    } else {
      setCart({ id: liveMode ? null : 'demo-cart', branchId: nextBranchId, version: 1, items: [] });
    }
  };

  const addProduct = async (product: Product) => {
    setError(null);
    setNotice(null);
    resetCheckoutKey();
    if (!authedLive || !sessionToken) {
      setCart((current) => {
        const existing = current.items.find((i) => i.branchProductId === product.branchProductId);
        return existing
          ? {
              ...current,
              version: current.version + 1,
              items: current.items.map((i) =>
                i.branchProductId === product.branchProductId
                  ? { ...i, quantity: Number(i.quantity) + 1 }
                  : i,
              ),
            }
          : {
              ...current,
              version: current.version + 1,
              items: [
                ...current.items,
                {
                  id: `guest-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  branchProductId: product.branchProductId,
                  quantity: 1,
                },
              ],
            };
      });
      return;
    }
    setBusy(true);
    try {
      setCart(
        await addCartItem(config, activeStoreSlug, sessionToken, {
          branchId: activeBranchId,
          branchProductId: product.branchProductId,
          quantity: 1,
          expectedVersion: cart.id ? cart.version : undefined,
        }),
      );
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Could not add that item.');
    } finally {
      setBusy(false);
    }
  };

  const updateQty = async (itemId: string, nextQty: number) => {
    setError(null);
    resetCheckoutKey();
    if (nextQty <= 0) {
      await removeItem(itemId);
      return;
    }
    if (!authedLive || !sessionToken) {
      setCart((current) => ({
        ...current,
        version: current.version + 1,
        items: current.items.map((i) => (i.id === itemId ? { ...i, quantity: nextQty } : i)),
      }));
      return;
    }
    setBusy(true);
    try {
      setCart(
        await updateCartItem(config, activeStoreSlug, sessionToken, itemId, {
          quantity: nextQty,
          expectedVersion: cart.version,
        }),
      );
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Could not update cart.');
    } finally {
      setBusy(false);
    }
  };

  const removeItem = async (itemId: string) => {
    setError(null);
    resetCheckoutKey();
    if (!authedLive || !sessionToken) {
      setCart((current) => ({
        ...current,
        version: current.version + 1,
        items: current.items.filter((i) => i.id !== itemId),
      }));
      return;
    }
    setBusy(true);
    try {
      setCart(await removeCartItem(config, activeStoreSlug, sessionToken, itemId, cart.version));
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Could not remove item.');
    } finally {
      setBusy(false);
    }
  };

  const syncAfterSignIn = async (token: string): Promise<string | null> => {
    if (!activeStoreSlug || !activeBranchId) return null;
    const guestItems = [...cart.items];
    let syncWarning: string | null = null;
    try {
      let serverCart = await fetchCart(config, activeStoreSlug, activeBranchId, token);
      for (const item of guestItems) {
        try {
          serverCart = await addCartItem(config, activeStoreSlug, token, {
            branchId: activeBranchId,
            branchProductId: item.branchProductId,
            quantity: Number(item.quantity),
            expectedVersion: serverCart.id ? serverCart.version : undefined,
          });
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
      const [orderList, notifRes] = await Promise.all([
        fetchOrders(config, activeStoreSlug, token),
        fetchNotifications(config, activeStoreSlug, token),
      ]);
      setOrders(orderList);
      setNotifications(notifRes.items);
      setUnreadCount(notifRes.unreadCount);
    } catch (reason: unknown) {
      const msg = reason instanceof Error ? reason.message : 'Could not load orders and alerts.';
      setOrdersError(msg);
      syncWarning = syncWarning ?? msg;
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
      setError(reason instanceof Error ? reason.message : 'Could not send code.');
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
      const syncWarning = await syncAfterSignIn(res.accessToken);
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
      const syncWarning = await syncAfterSignIn(res.accessToken);
      if (syncWarning) setError(syncWarning);
      setScreen(pendingAuthReturn);
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    const token = sessionToken;
    setBusy(true);
    setError(null);
    try {
      if (liveMode && token) {
        await logoutSession(config, token).catch(() => {});
      }
      setSessionToken(null);
      setSessionUser(null);
      setCart({ id: null, branchId: activeBranchId, version: 0, items: [] });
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
      resetCheckoutKey();
      setScreen('home');
      setNotice('Signed out.');
    } finally {
      setBusy(false);
    }
  };

  const requireAuthOrOpen = (target: Screen) => {
    if (liveMode && !authedLive) {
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
    if (liveMode && !authedLive) {
      setPendingAuthReturn('checkout');
      setScreen('auth');
      return;
    }
    setBusy(true);
    setError(null);
    if (!authedLive || !sessionToken) {
      const orderId = `demo-order-${Date.now()}`;
      const orderNumber = `SS-${Math.floor(1043 + Math.random() * 8900)}`;
      const nowIso = new Date().toISOString();
      const order: Order = {
        id: orderId,
        orderNumber,
        branchId: activeBranchId,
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
      const detail: OrderDetail = {
        order,
        branch: DEMO_BRANCHES[0] ?? null,
        items: cartProducts.map(({ item, product }, idx) => ({
          id: `demo-oi-${Date.now()}-${idx}`,
          branchProductId: product.branchProductId,
          productName: product.name,
          variantName: product.variantName,
          sku: null,
          quantity: item.quantity,
          unitPriceMinor: product.sellingPriceMinor,
          discountMinor: 0,
          taxMinor: 0,
          lineTotalMinor: product.sellingPriceMinor * Number(item.quantity),
        })),
        history: [
          {
            id: `demo-h-${Date.now()}`,
            fromStatus: null,
            toStatus: 'pending',
            reason: 'Order placed in demo mode',
            createdAt: nowIso,
          },
        ],
      };
      const notif: CustomerNotification = {
        id: `demo-notif-${Date.now()}`,
        orderId,
        type: 'order.placed',
        title: `Order #${orderNumber} received`,
        body: 'Your demo order is waiting for confirmation.',
        data: { orderId, orderNumber, status: 'pending' },
        readAt: null,
        createdAt: nowIso,
      };
      setOrders((curr) => [order, ...curr]);
      setDemoOrderDetails((curr) => ({ ...curr, [orderId]: detail }));
      setNotifications((curr) => [notif, ...curr]);
      setUnreadCount((c) => c + 1);
      setCart((curr) => ({ ...curr, items: [], version: curr.version + 1 }));
      setLastOrderNumber(orderNumber);
      setLastOrderId(orderId);
      setOrderNotes('');
      setQuote(null);
      resetCheckoutKey();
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
        : createIdempotencyKey('web');
    checkoutKeyRef.current = { signature: payloadSignature, key: idempotencyKey };
    try {
      const res = await submitCheckout(
        config,
        activeStoreSlug,
        sessionToken,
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
      );
      if (sandboxPaymentSelected) {
        const payment = await startSslcommerzPayment(
          config,
          activeStoreSlug,
          sessionToken,
          res.order.id,
        );
        window.location.assign(payment.paymentUrl);
        return;
      }
      setOrders((curr) => [res.order, ...curr]);
      setCart((curr) => ({ ...curr, id: null, items: [], version: 0 }));
      setLastOrderNumber(res.order.orderNumber);
      setLastOrderId(res.order.id);
      setOrderNotes('');
      setQuote(null);
      resetCheckoutKey();
      setScreen('success');
      fetchNotifications(config, activeStoreSlug, sessionToken)
        .then((notifRes) => {
          setNotifications(notifRes.items);
          setUnreadCount(notifRes.unreadCount);
        })
        .catch(() => {});
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Checkout failed.');
    } finally {
      setBusy(false);
    }
  };

  const openOrderDetail = useCallback(
    async (orderId: string) => {
      setError(null);
      setOrderDetailError(null);
      setLastOrderDetailId(orderId);
      setScreen('orderDetail');
      if (!authedLive || !sessionToken) {
        setSelectedOrderDetail(demoOrderDetails[orderId] ?? null);
        return;
      }
      setBusy(true);
      setSelectedOrderDetail(null);
      try {
        setSelectedOrderDetail(
          await fetchOrderDetail(config, activeStoreSlug, sessionToken, orderId),
        );
      } catch (reason: unknown) {
        const message = reason instanceof Error ? reason.message : 'Could not load order detail.';
        setOrderDetailError(message);
        setError(message);
      } finally {
        setBusy(false);
      }
    },
    [activeStoreSlug, authedLive, config, demoOrderDetails, sessionToken],
  );

  const handleReorder = useCallback(
    async (orderId: string) => {
      setError(null);
      setNotice(null);
      if (!authedLive || !sessionToken) {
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
        const result = await reorderOrder(config, activeStoreSlug, sessionToken, orderId);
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
    },
    [activeStoreSlug, authedLive, config, demoOrderDetails, sessionToken],
  );

  const handleCreateSavedList = useCallback(async () => {
    if (!authedLive || !sessionToken || !savedListName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const created = await createSavedList(config, activeStoreSlug, sessionToken, {
        branchId: activeBranchId,
        name: savedListName.trim(),
      });
      setSavedLists((current) => [created, ...current]);
      setSavedListName('');
      setNotice('Saved list created.');
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Could not create saved list.');
    } finally {
      setBusy(false);
    }
  }, [activeBranchId, activeStoreSlug, authedLive, config, savedListName, sessionToken]);

  const handleAddSavedListToCart = useCallback(
    async (listId: string) => {
      if (!authedLive || !sessionToken) return;
      setBusy(true);
      setError(null);
      try {
        const result = await addSavedListToCart(config, activeStoreSlug, sessionToken, listId);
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
    },
    [activeStoreSlug, authedLive, config, sessionToken],
  );

  const markSingleNotificationRead = useCallback(
    async (notification: CustomerNotification) => {
      if (notification.readAt) return;
      if (!authedLive || !sessionToken) {
        const nowIso = new Date().toISOString();
        setNotifications((curr) =>
          curr.map((n) => (n.id === notification.id ? { ...n, readAt: nowIso } : n)),
        );
        setUnreadCount((c) => Math.max(0, c - 1));
        return;
      }
      try {
        const updated = await markNotificationRead(
          config,
          activeStoreSlug,
          sessionToken,
          notification.id,
        );
        setNotifications((curr) =>
          curr.map((n) => (n.id === notification.id ? { ...n, readAt: updated.readAt } : n)),
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch (reason: unknown) {
        setError(reason instanceof Error ? reason.message : 'Could not mark alert read.');
      }
    },
    [activeStoreSlug, authedLive, config, sessionToken],
  );

  const handleOpenNotification = useCallback(
    async (notification: CustomerNotification) => {
      await markSingleNotificationRead(notification);
      if (notification.orderId) {
        await openOrderDetail(notification.orderId);
      }
    },
    [markSingleNotificationRead, openOrderDetail],
  );

  useEffect(() => {
    const visibleNotifs =
      notifFilter === 'unread' ? notifications.filter((n) => !n.readAt) : notifications;

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const inEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if (event.key === 'Escape') {
        if (screen === 'product') setScreen('home');
        if (screen === 'orderDetail') setScreen('orders');
        return;
      }

      if (screen !== 'notifications' || inEditable || visibleNotifs.length === 0) return;

      if (event.key === 'j' || event.key === 'J' || event.key === 'ArrowDown') {
        event.preventDefault();
        setFocusedNotifIdx((idx) => Math.min(visibleNotifs.length - 1, idx + 1));
      } else if (event.key === 'k' || event.key === 'K' || event.key === 'ArrowUp') {
        event.preventDefault();
        setFocusedNotifIdx((idx) => Math.max(0, idx - 1));
      } else if (event.key === 'Enter') {
        const chosen = visibleNotifs[focusedNotifIdx];
        if (chosen) {
          event.preventDefault();
          void handleOpenNotification(chosen);
        }
      } else if (event.key === 'u' || event.key === 'U') {
        const chosen = visibleNotifs[focusedNotifIdx];
        if (chosen && !chosen.readAt) {
          event.preventDefault();
          void markSingleNotificationRead(chosen);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    screen,
    notifications,
    notifFilter,
    focusedNotifIdx,
    handleOpenNotification,
    markSingleNotificationRead,
  ]);

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;
    const nowIso = new Date().toISOString();
    if (!authedLive || !sessionToken) {
      setNotifications((curr) => curr.map((n) => (n.readAt ? n : { ...n, readAt: nowIso })));
      setUnreadCount(0);
      return;
    }
    setBusy(true);
    try {
      await markAllNotificationsRead(config, activeStoreSlug, sessionToken);
      setNotifications((curr) => curr.map((n) => (n.readAt ? n : { ...n, readAt: nowIso })));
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

  const activeTab =
    screen === 'orders' || screen === 'orderDetail' || screen === 'success'
      ? 'orders'
      : screen === 'cart' || screen === 'checkout' || screen === 'auth'
        ? 'cart'
        : screen === 'notifications'
          ? 'notifications'
          : 'home';

  const navItems = [
    { id: 'home' as const, label: 'Shop', Icon: ShopIcon, badge: 0 },
    { id: 'cart' as const, label: 'Cart', Icon: BagIcon, badge: cartCount },
    { id: 'orders' as const, label: 'Orders', Icon: ClockIcon, badge: 0 },
    { id: 'notifications' as const, label: 'Alerts', Icon: BellIcon, badge: unreadCount },
  ];

  const activeOrder = orders.find((order) => isActiveOrderStatus(order.status)) ?? null;

  const buyAgainProducts = useMemo(() => {
    if (liveMode) return [];
    const orderedIds = new Set<string>();
    for (const detail of Object.values(demoOrderDetails)) {
      for (const item of detail.items) {
        orderedIds.add(item.branchProductId);
      }
    }
    return products.filter((p) => orderedIds.has(p.branchProductId)).slice(0, 4);
  }, [demoOrderDetails, liveMode, products]);

  const renderHome = () => (
    <section aria-label="Product catalog">
      <div className="catalog-intro">
        <h1>Daily provisions</h1>
        <p>Fresh groceries from {branchName}, priced cleanly for pickup or doorstep delivery.</p>
      </div>

      <div className="search-bar">
        <SearchIcon size={18} />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search groceries, brands…"
          aria-label="Search products"
        />
        {search && (
          <button
            type="button"
            className="clear-btn"
            aria-label="Clear search"
            onClick={() => setSearch('')}
          >
            <CloseIcon size={15} />
          </button>
        )}
      </div>

      {categories.length > 0 && (
        <div className="chip-row" role="tablist" aria-label="Categories">
          {categories.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                className={`chip ${active ? 'is-active' : ''}`}
                onClick={() => setCategory(cat)}
              >
                {cat}
              </button>
            );
          })}
        </div>
      )}

      {!catalogError && !search.trim() && category === 'All' && buyAgainProducts.length > 0 && (
        <div className="buy-again-block" aria-label="Buy again">
          <div className="section-header">
            <h2>Buy again</h2>
            <span className="section-count">From recent orders</span>
          </div>
          <div className="buy-again-rail">
            {buyAgainProducts.map((product) => {
              const entry = cartItemByProduct.get(product.branchProductId);
              return (
                <div key={`again-${product.branchProductId}`} className="buy-again-card">
                  <div className="buy-again-meta">
                    <span className="buy-again-name">{product.name}</span>
                    <span className="buy-again-price tabular">
                      {formatMoney(product.sellingPriceMinor)} ·{' '}
                      {product.variantName ?? product.unitLabel ?? '1 unit'}
                    </span>
                  </div>
                  {entry ? (
                    <Stepper
                      compact
                      disabled={busy}
                      quantity={entry.quantity}
                      onDecrement={() => void updateQty(entry.id, entry.quantity - 1)}
                      onIncrement={() => void updateQty(entry.id, entry.quantity + 1)}
                    />
                  ) : (
                    <button
                      type="button"
                      className="add-btn"
                      disabled={busy}
                      aria-label={`Add ${product.name} again`}
                      onClick={() => void addProduct(product)}
                    >
                      Add
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {catalogError ? (
        <div className="empty-state" role="alert">
          <h3>Could not load catalog</h3>
          <p>{catalogError}</p>
          <button
            type="button"
            className="btn-primary"
            onClick={() =>
              activeStoreSlug && activeBranchId
                ? void loadCatalog(activeStoreSlug, activeBranchId)
                : void loadStoresAndBranches()
            }
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          <div className="section-header">
            <h2>{category === 'All' ? 'Store catalog' : category}</h2>
            <span className="section-count tabular">
              {visibleProducts.length} {visibleProducts.length === 1 ? 'item' : 'items'}
            </span>
          </div>

          {visibleProducts.length === 0 ? (
            <div className="empty-state">
              <h3>
                {busy
                  ? 'Loading products…'
                  : products.length === 0
                    ? 'No products available'
                    : 'No matching products'}
              </h3>
              <p>
                {busy
                  ? 'Fetching available items from this branch.'
                  : products.length === 0
                    ? 'This branch does not have active items listed right now.'
                    : 'Try another search term or clear your category filter.'}
              </p>
              {!busy && products.length > 0 && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setSearch('');
                    setCategory('All');
                  }}
                >
                  Show all products
                </button>
              )}
            </div>
          ) : (
            <div className="product-grid">
              {visibleProducts.map((product) => {
                const imgs = getProductImages(product);
                const discount = getDiscountPercent(
                  product.sellingPriceMinor,
                  product.compareAtPriceMinor,
                );
                const entry = cartItemByProduct.get(product.branchProductId);
                return (
                  <article key={product.branchProductId} className="product-card">
                    <button
                      type="button"
                      className="product-media"
                      aria-label={`View ${product.name}`}
                      onClick={() => openProduct(product)}
                    >
                      {imgs[0] ? <img src={imgs[0]} alt={product.name} /> : <BagIcon size={28} />}
                      {discount !== null && (
                        <span className="discount-badge tabular">-{discount}%</span>
                      )}
                    </button>

                    <button
                      type="button"
                      className="product-link"
                      onClick={() => openProduct(product)}
                    >
                      <span className="product-name">{product.name}</span>
                      <span className="product-unit">
                        {product.variantName ?? product.unitLabel ?? '1 unit'}
                        {product.brand ? ` · ${product.brand}` : ''}
                      </span>
                    </button>

                    <div className="product-bottom">
                      <div className="price-stack">
                        <span className="price tabular">
                          {formatMoney(product.sellingPriceMinor)}
                        </span>
                        <span className="unit-price-hint tabular">
                          {formatUnitPriceLabel(
                            product.sellingPriceMinor,
                            'BDT',
                            product.unitLabel,
                            product.variantName,
                          )}
                        </span>
                        {product.compareAtPriceMinor !== null &&
                          product.compareAtPriceMinor > product.sellingPriceMinor && (
                            <span className="compare-price tabular">
                              {formatMoney(product.compareAtPriceMinor)}
                            </span>
                          )}
                      </div>

                      {entry ? (
                        <Stepper
                          compact
                          disabled={busy}
                          quantity={entry.quantity}
                          onDecrement={() => void updateQty(entry.id, entry.quantity - 1)}
                          onIncrement={() => void updateQty(entry.id, entry.quantity + 1)}
                        />
                      ) : (
                        <button
                          type="button"
                          className="add-btn"
                          disabled={busy}
                          aria-label={`Add ${product.name} to cart`}
                          onClick={() => void addProduct(product)}
                        >
                          Add
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );

  const renderProduct = (product: Product) => {
    const gallery = getProductImages(product);
    const activeUrl = gallery[activeImageIdx] ?? gallery[0];
    const discount = getDiscountPercent(product.sellingPriceMinor, product.compareAtPriceMinor);
    const entry = cartItemByProduct.get(product.branchProductId);

    return (
      <section className="stack" style={{ maxWidth: 820 }} aria-label={product.name}>
        <button type="button" className="back-btn" onClick={() => setScreen('home')}>
          <ChevronLeftIcon size={18} />
          Back to catalog
        </button>

        <div className="detail-layout">
          <div>
            <div className="detail-media">
              {activeUrl ? <img src={activeUrl} alt={product.name} /> : <BagIcon size={42} />}
              {discount !== null && (
                <span className="discount-badge tabular" style={{ top: 12, left: 12 }}>
                  Save {discount}%
                </span>
              )}
            </div>
            {gallery.length > 1 && (
              <div className="thumb-strip">
                {gallery.map((url, idx) => (
                  <button
                    key={url}
                    type="button"
                    className={`thumb-btn ${idx === activeImageIdx ? 'is-active' : ''}`}
                    aria-label={`Show image ${idx + 1}`}
                    onClick={() => setActiveImageIdx(idx)}
                  >
                    <img src={url} alt="" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="detail-info">
            <span className="row-sub">
              {product.brand ?? 'SuperShop'} ·{' '}
              {product.variantName ?? product.unitLabel ?? '1 unit'}
            </span>
            <h1 className="page-title">{product.name}</h1>
            <div className="detail-price-row">
              <span className="detail-price tabular">{formatMoney(product.sellingPriceMinor)}</span>
              {product.compareAtPriceMinor !== null &&
                product.compareAtPriceMinor > product.sellingPriceMinor && (
                  <span className="compare-price tabular" style={{ fontSize: 14 }}>
                    {formatMoney(product.compareAtPriceMinor)}
                  </span>
                )}
            </div>
            {product.description && (
              <p className="summary-note" style={{ fontSize: 15 }}>
                {product.description}
              </p>
            )}

            {entry ? (
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 8 }}>
                <Stepper
                  disabled={busy}
                  quantity={entry.quantity}
                  onDecrement={() => void updateQty(entry.id, entry.quantity - 1)}
                  onIncrement={() => void updateQty(entry.id, entry.quantity + 1)}
                />
                <button
                  type="button"
                  className="btn-primary"
                  style={{ flex: 1 }}
                  onClick={() => setScreen('cart')}
                >
                  View cart
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn-primary"
                disabled={busy}
                onClick={() => void addProduct(product)}
              >
                Add to cart
              </button>
            )}
          </div>
        </div>
      </section>
    );
  };

  const renderCart = () => (
    <section className="stack" aria-label="Shopping cart">
      <h1 className="page-title">Cart</h1>
      {cartProducts.length === 0 ? (
        <div className="empty-state">
          <BagIcon size={28} />
          <h3>Your cart is empty</h3>
          <p>Add items from the store catalog to start an order.</p>
          <button type="button" className="btn-secondary" onClick={() => setScreen('home')}>
            Browse products
          </button>
        </div>
      ) : (
        <>
          <div className="list-card">
            {cartProducts.map(({ item, product }) => {
              const img = getProductImages(product)[0];
              return (
                <div key={item.id} className="list-row">
                  <div className="thumb">
                    {img ? <img src={img} alt={product.name} /> : <BagIcon size={18} />}
                  </div>
                  <div className="row-meta">
                    <span className="row-title">{product.name}</span>
                    <span className="row-sub tabular">
                      {product.variantName ?? product.unitLabel ?? '1 unit'} ·{' '}
                      {formatMoney(product.sellingPriceMinor)}
                    </span>
                    <div className="row-actions">
                      <Stepper
                        compact
                        disabled={busy}
                        quantity={Number(item.quantity)}
                        onDecrement={() => void updateQty(item.id, Number(item.quantity) - 1)}
                        onIncrement={() => void updateQty(item.id, Number(item.quantity) + 1)}
                      />
                      <button
                        type="button"
                        className="link-btn link-danger"
                        disabled={busy}
                        onClick={() => void removeItem(item.id)}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                  <strong className="tabular" style={{ fontSize: 13 }}>
                    {formatMoney(product.sellingPriceMinor * Number(item.quantity))}
                  </strong>
                </div>
              );
            })}
          </div>

          <div className="surface-card">
            <div className="summary-line is-muted">
              <span>Subtotal ({cartCount} items)</span>
              <span className="tabular">{formatMoney(cartSubtotal)}</span>
            </div>
            <div className="summary-line is-muted">
              <span>Delivery &amp; fees</span>
              <span>Confirmed at checkout</span>
            </div>
            <div className="summary-line is-total">
              <span>Estimated total</span>
              <span className="tabular">{formatMoney(cartSubtotal)}</span>
            </div>
            <p className="summary-note">
              Final prices and stock availability are verified by the server when placing your
              order.
            </p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => requireAuthOrOpen('checkout')}
            >
              {liveMode && !authedLive ? 'Verify phone to checkout' : 'Continue to checkout'}
            </button>
          </div>
        </>
      )}
      {authedLive && (
        <section className="surface-card" aria-label="Saved lists">
          <div className="page-title-row">
            <div>
              <h2 className="panel-title">Saved lists</h2>
              <p className="summary-note">Create a reusable list for this branch.</p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, marginBottom: savedLists.length ? 12 : 0 }}>
            <input
              className="search-input"
              aria-label="Saved list name"
              value={savedListName}
              onChange={(event) => setSavedListName(event.target.value)}
              placeholder="Weekly groceries"
            />
            <button
              type="button"
              className="btn-primary"
              disabled={busy || !savedListName.trim()}
              onClick={() => void handleCreateSavedList()}
            >
              Create
            </button>
          </div>
          {savedLists.map((list) => (
            <div className="summary-line" key={list.id}>
              <span>
                <strong>{list.name}</strong>
                <small style={{ display: 'block' }}>{list.items.length} items</small>
              </span>
              <button
                type="button"
                className="btn-secondary"
                disabled={busy}
                onClick={() => void handleAddSavedListToCart(list.id)}
              >
                Add to cart
              </button>
            </div>
          ))}
          {savedLists.length === 0 && <p className="summary-note">No saved lists yet.</p>}
        </section>
      )}
    </section>
  );

  const renderAuth = () => (
    <section className="stack" aria-label="Sign in">
      <button type="button" className="back-btn" onClick={() => setScreen(authBackScreen)}>
        <ChevronLeftIcon size={18} />
        Back
      </button>
      <h1 className="page-title">Sign in to continue</h1>
      <p className="summary-note" style={{ fontSize: 14 }}>
        Verify your phone number to place orders, track live updates, and receive alerts.
      </p>

      <div className="segment" role="tablist" aria-label="Sign in method">
        <button
          type="button"
          role="tab"
          aria-selected={authMode === 'otp'}
          className={authMode === 'otp' ? 'is-active' : ''}
          onClick={() => {
            setAuthMode('otp');
            setError(null);
          }}
        >
          Phone OTP
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={authMode === 'password'}
          className={authMode === 'password' ? 'is-active' : ''}
          onClick={() => {
            setAuthMode('password');
            setError(null);
          }}
        >
          Email sign-in
        </button>
      </div>

      <div className="surface-card">
        {authMode === 'otp' ? (
          <form
            style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            onSubmit={(e) => {
              e.preventDefault();
              void (otpSent ? handleVerifyOtp() : handleSendOtp());
            }}
          >
            <div className="field">
              <label htmlFor="otp-phone">Phone number</label>
              <input
                id="otp-phone"
                type="tel"
                value={phoneInput}
                onChange={(e) => {
                  const next = e.target.value;
                  setPhoneInput(next);
                  if (otpSent) {
                    setOtpSent(false);
                    setOtpCode('');
                    setOtpDevHint(null);
                    setOtpCooldown(0);
                    setNotice(null);
                  }
                }}
                placeholder="+8801712345678"
              />
            </div>
            {otpSent && (
              <>
                <div className="field">
                  <label htmlFor="otp-code">6-digit verification code</label>
                  <input
                    id="otp-code"
                    inputMode="numeric"
                    className="code-input tabular"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                    placeholder="123456"
                  />
                </div>
                <div className="field">
                  <label htmlFor="otp-name">Name (optional for new accounts)</label>
                  <input
                    id="otp-name"
                    type="text"
                    value={otpDisplayName}
                    onChange={(e) => setOtpDisplayName(e.target.value)}
                    placeholder="Your name"
                  />
                </div>
                {otpDevHint && (
                  <div className="banner banner-notice" style={{ marginBottom: 0 }}>
                    Dev verification code: <strong className="tabular">{otpDevHint}</strong>
                  </div>
                )}
              </>
            )}
            {otpSent ? (
              <>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={busy || otpCode.length !== 6}
                >
                  {busy ? 'Verifying…' : 'Verify and continue'}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={busy || otpCooldown > 0}
                  onClick={() => void handleSendOtp()}
                >
                  {otpCooldown > 0 ? `Resend in ${otpCooldown}s` : 'Resend code'}
                </button>
              </>
            ) : (
              <button type="submit" className="btn-primary" disabled={busy || otpCooldown > 0}>
                {busy ? 'Sending…' : otpCooldown > 0 ? `Wait ${otpCooldown}s` : 'Send OTP code'}
              </button>
            )}
          </form>
        ) : (
          <form
            style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            onSubmit={(e) => {
              e.preventDefault();
              void handlePasswordLogin();
            }}
          >
            <div className="field">
              <label htmlFor="auth-email">Email</label>
              <input
                id="auth-email"
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="you@example.com"
              />
            </div>
            <div className="field">
              <label htmlFor="auth-password">Password</label>
              <input
                id="auth-password"
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Password"
              />
            </div>
            <button type="submit" className="btn-primary" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        )}
      </div>
    </section>
  );

  const renderCheckout = () => {
    const subtotal = quote ? quote.subtotalMinor : cartSubtotal;
    const total = quote ? quote.totalMinor : cartSubtotal;
    const currency = quote?.currency ?? 'BDT';

    return (
      <section className="stack" aria-label="Checkout">
        <button type="button" className="back-btn" onClick={() => setScreen('cart')}>
          <ChevronLeftIcon size={18} />
          Back to cart
        </button>
        <h1 className="page-title">Checkout</h1>
        {sessionUser && (
          <p className="order-meta">
            Ordering as {sessionUser.displayName}
            {sessionUser.phone ? ` · ${sessionUser.phone}` : ''}
          </p>
        )}

        <div className="field">
          <span style={{ fontSize: 14, fontWeight: 600 }}>Fulfillment method</span>
          <div className="choice-grid" role="radiogroup" aria-label="Fulfillment method">
            <button
              type="button"
              role="radio"
              aria-checked={fulfillment === 'pickup'}
              className={`choice-card ${fulfillment === 'pickup' ? 'is-selected' : ''}`}
              onClick={() => setFulfillment('pickup')}
            >
              <BagIcon size={18} />
              <strong>Pickup</strong>
              <p>Collect at {branchName}</p>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={fulfillment === 'delivery'}
              className={`choice-card ${fulfillment === 'delivery' ? 'is-selected' : ''}`}
              onClick={() => setFulfillment('delivery')}
            >
              <TruckIcon size={18} />
              <strong>Delivery</strong>
              <p>Delivered to your door</p>
            </button>
          </div>
        </div>

        {sandboxPaymentEnabled && (
          <div className="field">
            <span style={{ fontSize: 14, fontWeight: 600 }}>Payment method</span>
            <div className="choice-grid" role="radiogroup" aria-label="Payment method">
              <button
                type="button"
                role="radio"
                aria-checked={!sandboxPaymentSelected}
                className={`choice-card ${!sandboxPaymentSelected ? 'is-selected' : ''}`}
                onClick={() => setSandboxPaymentSelected(false)}
              >
                <strong>{fulfillment === 'pickup' ? 'Pay at pickup' : 'Cash on delivery'}</strong>
                <p>Pay when you collect or receive your order.</p>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={sandboxPaymentSelected}
                className={`choice-card ${sandboxPaymentSelected ? 'is-selected' : ''}`}
                onClick={() => setSandboxPaymentSelected(true)}
              >
                <strong>SSLCommerz sandbox</strong>
                <p>Developer testing only. No real payment is collected.</p>
              </button>
            </div>
          </div>
        )}

        <div className="field">
          <label htmlFor="order-notes">Notes for the store (optional)</label>
          <textarea
            id="order-notes"
            maxLength={500}
            value={orderNotes}
            onChange={(e) => setOrderNotes(e.target.value)}
            placeholder="Gate code, packing preference, or timing note"
          />
        </div>

        <div className="receipt-card">
          <div className="receipt-head">
            <span className="receipt-brand">{activeStore.name}</span>
            <span className="receipt-meta">
              {branchName} · {fulfillment === 'pickup' ? 'Pickup' : 'Delivery'}
            </span>
          </div>

          <div className="receipt-items">
            {cartProducts.map(({ item, product }) => (
              <div key={item.id} className="receipt-item">
                <div>
                  <span className="receipt-item-name">{product.name}</span>
                  <span className="receipt-item-sub tabular">
                    {Number(item.quantity)} × {formatMoney(product.sellingPriceMinor, currency)}
                  </span>
                </div>
                <span className="tabular">
                  {formatMoney(product.sellingPriceMinor * Number(item.quantity), currency)}
                </span>
              </div>
            ))}
          </div>

          <hr className="receipt-rule-dashed" />

          <div className="summary-line is-muted">
            <span>Payment method</span>
            <span>
              {sandboxPaymentSelected
                ? 'SSLCommerz sandbox (test only)'
                : fulfillment === 'pickup'
                  ? 'Pay at pickup'
                  : 'Cash on delivery'}
            </span>
          </div>
          <div className="summary-line is-muted">
            <span>Subtotal</span>
            <span className="tabular">{formatMoney(subtotal, currency)}</span>
          </div>
          {quote && (
            <>
              <div className="summary-line is-muted">
                <span>Delivery fee</span>
                <span className="tabular">{formatMoney(quote.deliveryFeeMinor, currency)}</span>
              </div>
              {quote.discountMinor > 0 && (
                <div className="summary-line is-muted">
                  <span>Discount</span>
                  <span className="tabular">-{formatMoney(quote.discountMinor, currency)}</span>
                </div>
              )}
              {quote.taxMinor > 0 && (
                <div className="summary-line is-muted">
                  <span>Tax</span>
                  <span className="tabular">{formatMoney(quote.taxMinor, currency)}</span>
                </div>
              )}
            </>
          )}
          {quoteLoading && <p className="summary-note">Verifying latest server prices…</p>}
          {quoteError && (
            <div className="banner banner-error" style={{ marginBottom: 0 }}>
              <span>{quoteError}</span>
              <button
                type="button"
                className="link-btn link-primary"
                onClick={() => void loadQuote()}
              >
                Retry
              </button>
            </div>
          )}
          <div className="receipt-total-row">
            <span>Total</span>
            <span className="tabular">{formatMoney(total, currency)}</span>
          </div>
          <button
            type="button"
            className="btn-primary"
            disabled={busy || !cartProducts.length || quoteLoading || Boolean(quoteError)}
            onClick={() => void placeOrder()}
          >
            {busy ? 'Placing order…' : 'Place order'}
          </button>
          <span className="receipt-foot">Server-verified prices · No hidden charges</span>
        </div>
      </section>
    );
  };

  const renderOrders = () => (
    <section className="stack" aria-label="Orders">
      <div className="page-title-row">
        <h1 className="page-title">Orders</h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {authedLive && (
            <button
              type="button"
              className="link-btn link-primary"
              disabled={busy}
              onClick={() => void handleSignOut()}
            >
              Sign out
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            aria-label="Refresh orders"
            onClick={() =>
              authedLive ? void refreshAuthedData() : setNotice('Demo data refreshed.')
            }
          >
            <RefreshIcon size={18} />
          </button>
        </div>
      </div>

      {liveMode && !authedLive ? (
        <div className="empty-state">
          <ClockIcon size={28} />
          <h3>Sign in to view your orders</h3>
          <p>Verify your phone number to track order preparation and status history.</p>
          <button type="button" className="btn-primary" onClick={() => requireAuthOrOpen('orders')}>
            Sign in
          </button>
        </div>
      ) : ordersError && orders.length === 0 ? (
        <div className="empty-state" role="alert">
          <ClockIcon size={28} />
          <h3>Could not load orders</h3>
          <p>{ordersError}</p>
          <button type="button" className="btn-primary" onClick={() => void refreshAuthedData()}>
            Retry
          </button>
        </div>
      ) : orders.length === 0 ? (
        <div className="empty-state">
          <ClockIcon size={28} />
          <h3>No orders yet</h3>
          <p>Once you place an order, you can track its preparation and handover timeline here.</p>
        </div>
      ) : (
        orders.map((order) => (
          <button
            key={order.id}
            type="button"
            className="order-card"
            onClick={() => void openOrderDetail(order.id)}
          >
            <div className="order-top">
              <div>
                <h2 className="order-num tabular">#{order.orderNumber}</h2>
                <p className="order-meta">
                  {formatRelativeTime(order.createdAt)} ·{' '}
                  {order.fulfillmentMethod === 'pickup' ? 'Pickup' : 'Delivery'}
                </p>
              </div>
              <StatusBadge status={order.status} />
            </div>
            <OrderTimeline status={order.status} fulfillmentMethod={order.fulfillmentMethod} />
            <div className="order-bottom">
              <span className="row-sub">
                {formatPaymentLabel(
                  order.paymentStatus,
                  order.paymentMethod,
                  order.fulfillmentMethod,
                )}
              </span>
              <span className="order-total-wrap tabular">
                {formatMoney(order.totalMinor, order.currency)}
                <ChevronRightIcon size={16} />
              </span>
            </div>
          </button>
        ))
      )}
    </section>
  );

  const renderOrderDetail = () => (
    <section className="stack" aria-label="Order detail">
      <button type="button" className="back-btn" onClick={() => setScreen('orders')}>
        <ChevronLeftIcon size={18} />
        Back to orders
      </button>

      {busy && !selectedOrderDetail ? (
        <div className="empty-state">
          <p>Loading order timeline…</p>
        </div>
      ) : !selectedOrderDetail ? (
        <div className="empty-state" role={orderDetailError ? 'alert' : undefined}>
          <h3>Order unavailable</h3>
          <p>{orderDetailError ?? 'We could not load details for this order.'}</p>
          {authedLive && lastOrderDetailId && (
            <button
              type="button"
              className="btn-primary"
              onClick={() => void openOrderDetail(lastOrderDetailId)}
            >
              Retry
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="order-card order-card-static">
            <div className="order-top">
              <div>
                <h1 className="page-title tabular">#{selectedOrderDetail.order.orderNumber}</h1>
                <p className="order-meta">
                  {new Date(selectedOrderDetail.order.createdAt).toLocaleString()} ·{' '}
                  {selectedOrderDetail.order.fulfillmentMethod === 'pickup' ? 'Pickup' : 'Delivery'}
                </p>
              </div>
              <StatusBadge status={selectedOrderDetail.order.status} />
            </div>

            {selectedOrderDetail.order.handoverReady && (
              <div className="handover-ticket">
                <strong>Handover ticket ready</strong>
                <span>
                  Share the one-time 6-digit code provided by branch staff to complete handover.
                  {selectedOrderDetail.order.handoverCodeExpiresAt
                    ? ` Expires at ${new Date(
                        selectedOrderDetail.order.handoverCodeExpiresAt,
                      ).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
                    : ''}
                </span>
              </div>
            )}

            <OrderTimeline
              status={selectedOrderDetail.order.status}
              fulfillmentMethod={selectedOrderDetail.order.fulfillmentMethod}
              history={selectedOrderDetail.history}
            />
          </div>

          {selectedOrderDetail.branch && (
            <div className="surface-card">
              <strong style={{ fontSize: 14 }}>Branch</strong>
              <div>
                <strong>
                  {selectedOrderDetail.branch.name} ({selectedOrderDetail.branch.code})
                </strong>
                <p className="order-meta">{selectedOrderDetail.branch.address}</p>
              </div>
            </div>
          )}

          <div className="receipt-card">
            <div className="receipt-head">
              <span className="receipt-brand">{activeStore.name}</span>
              <span className="receipt-meta tabular">
                Receipt #{selectedOrderDetail.order.orderNumber} ·{' '}
                {new Date(selectedOrderDetail.order.createdAt).toLocaleDateString()}
              </span>
            </div>

            {selectedOrderDetail.items.length > 0 && (
              <div className="receipt-items">
                {selectedOrderDetail.items.map((item) => (
                  <div key={item.id} className="receipt-item">
                    <div>
                      <span className="receipt-item-name">{item.productName}</span>
                      <span className="receipt-item-sub tabular">
                        {Number(item.quantity)} ×{' '}
                        {formatMoney(item.unitPriceMinor, selectedOrderDetail.order.currency)}
                        {item.variantName ? ` · ${item.variantName}` : ''}
                      </span>
                    </div>
                    <strong className="tabular">
                      {formatMoney(item.lineTotalMinor, selectedOrderDetail.order.currency)}
                    </strong>
                  </div>
                ))}
              </div>
            )}

            <hr className="receipt-rule-dashed" />

            <div className="summary-line is-muted">
              <span>Payment</span>
              <span>
                {formatPaymentLabel(
                  selectedOrderDetail.order.paymentStatus,
                  selectedOrderDetail.order.paymentMethod,
                  selectedOrderDetail.order.fulfillmentMethod,
                )}
              </span>
            </div>
            {selectedOrderDetail.order.subtotalMinor !== undefined && (
              <div className="summary-line is-muted">
                <span>Subtotal</span>
                <span className="tabular">
                  {formatMoney(
                    selectedOrderDetail.order.subtotalMinor,
                    selectedOrderDetail.order.currency,
                  )}
                </span>
              </div>
            )}
            {selectedOrderDetail.order.deliveryFeeMinor !== undefined && (
              <div className="summary-line is-muted">
                <span>Delivery fee</span>
                <span className="tabular">
                  {formatMoney(
                    selectedOrderDetail.order.deliveryFeeMinor,
                    selectedOrderDetail.order.currency,
                  )}
                </span>
              </div>
            )}
            {Boolean(selectedOrderDetail.order.discountMinor) && (
              <div className="summary-line is-muted">
                <span>Discount</span>
                <span className="tabular">
                  -
                  {formatMoney(
                    selectedOrderDetail.order.discountMinor ?? 0,
                    selectedOrderDetail.order.currency,
                  )}
                </span>
              </div>
            )}
            {Boolean(selectedOrderDetail.order.taxMinor) && (
              <div className="summary-line is-muted">
                <span>Tax</span>
                <span className="tabular">
                  {formatMoney(
                    selectedOrderDetail.order.taxMinor ?? 0,
                    selectedOrderDetail.order.currency,
                  )}
                </span>
              </div>
            )}
            <div className="receipt-total-row">
              <span>Total</span>
              <span className="tabular">
                {formatMoney(
                  selectedOrderDetail.order.totalMinor,
                  selectedOrderDetail.order.currency,
                )}
              </span>
            </div>
            {selectedOrderDetail.order.notes && (
              <p className="summary-note">Note: {selectedOrderDetail.order.notes}</p>
            )}
            <span className="receipt-foot">Keep this receipt for pickup or delivery handover.</span>
          </div>
          {(liveMode || authedLive) && (
            <button
              type="button"
              className="btn-primary"
              disabled={busy}
              onClick={() => void handleReorder(selectedOrderDetail.order.id)}
            >
              {busy ? 'Adding items…' : 'Reorder'}
            </button>
          )}
        </>
      )}
    </section>
  );

  const renderNotifications = () => {
    const visible =
      notifFilter === 'unread' ? notifications.filter((n) => !n.readAt) : notifications;
    const groups = groupByDayBucket(visible);
    let runningIndex = 0;

    return (
      <section className="stack" aria-label="Order alerts">
        <div className="page-title-row">
          <div>
            <h1 className="page-title">Alerts</h1>
            <div className="shortcut-hint" aria-hidden="true">
              <span>
                <span className="kbd">J</span> / <span className="kbd">K</span> move
              </span>
              <span>
                <span className="kbd">Enter</span> open
              </span>
              <span>
                <span className="kbd">U</span> mark read
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {unreadCount > 0 && (!liveMode || authedLive) && (
              <button
                type="button"
                className="link-btn link-primary"
                onClick={() => void handleMarkAllRead()}
              >
                Mark all read
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              aria-label="Refresh alerts"
              onClick={() =>
                authedLive ? void refreshAuthedData() : setNotice('Demo alerts refreshed.')
              }
            >
              <RefreshIcon size={18} />
            </button>
          </div>
        </div>

        {liveMode && !authedLive ? (
          <div className="empty-state">
            <BellIcon size={28} />
            <h3>Sign in for order alerts</h3>
            <p>Get notified when your order is confirmed, packed, ready, or out for delivery.</p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => requireAuthOrOpen('notifications')}
            >
              Sign in
            </button>
          </div>
        ) : (
          <>
            <div className="segment" role="tablist" aria-label="Alert filter">
              <button
                type="button"
                role="tab"
                aria-selected={notifFilter === 'all'}
                className={notifFilter === 'all' ? 'is-active' : ''}
                onClick={() => {
                  setNotifFilter('all');
                  setFocusedNotifIdx(0);
                }}
              >
                All ({notifications.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={notifFilter === 'unread'}
                className={notifFilter === 'unread' ? 'is-active' : ''}
                onClick={() => {
                  setNotifFilter('unread');
                  setFocusedNotifIdx(0);
                }}
              >
                Unread ({unreadCount})
              </button>
            </div>

            {ordersError && notifications.length === 0 ? (
              <div className="empty-state" role="alert">
                <BellIcon size={28} />
                <h3>Could not load alerts</h3>
                <p>{ordersError}</p>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void refreshAuthedData()}
                >
                  Retry
                </button>
              </div>
            ) : visible.length === 0 ? (
              <div className="empty-state">
                <BellIcon size={28} />
                <h3>{notifFilter === 'unread' ? 'All caught up' : 'No alerts yet'}</h3>
                <p>
                  {notifFilter === 'unread'
                    ? 'You have no unread order updates right now.'
                    : 'Status updates for your orders will appear here.'}
                </p>
              </div>
            ) : (
              groups.map((group) => (
                <div key={group.label} className="alert-group">
                  <span className="alert-group-label">{group.label}</span>
                  <div className="list-card" style={{ padding: 0 }}>
                    {group.items.map((item) => {
                      const itemIdx = runningIndex;
                      runningIndex += 1;
                      const isUnread = !item.readAt;
                      const isFocused = itemIdx === focusedNotifIdx;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`notif-item ${isFocused ? 'is-focused' : ''}`}
                          onMouseEnter={() => setFocusedNotifIdx(itemIdx)}
                          onClick={() => void handleOpenNotification(item)}
                        >
                          <span
                            className={`notif-dot ${isUnread ? 'is-unread' : ''}`}
                            aria-hidden="true"
                          />
                          <div className="notif-content">
                            <div className="notif-head">
                              <strong style={{ fontWeight: isUnread ? 700 : 500 }}>
                                {item.title}
                              </strong>
                              <time dateTime={item.createdAt} className="tabular">
                                {formatRelativeTime(item.createdAt)}
                              </time>
                            </div>
                            <p>{item.body}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </>
        )}
      </section>
    );
  };

  const renderSuccess = () => (
    <section className="success-state" aria-live="polite">
      <div className="success-icon">
        <CheckIcon size={28} />
      </div>
      <h1 className="page-title">Order received</h1>
      {lastOrderNumber && (
        <strong className="tabular" style={{ color: 'var(--primary)' }}>
          #{lastOrderNumber}
        </strong>
      )}
      <p className="summary-note" style={{ fontSize: 14 }}>
        Your order has been sent to {branchName} and is waiting for store confirmation.
      </p>
      <div className="success-actions">
        <button
          type="button"
          className="btn-primary"
          onClick={() => (lastOrderId ? void openOrderDetail(lastOrderId) : setScreen('orders'))}
        >
          Track order
        </button>
        <button type="button" className="btn-secondary" onClick={() => setScreen('home')}>
          Continue shopping
        </button>
      </div>
    </section>
  );

  const showMiniCart = screen === 'home' && cartCount > 0;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-group">
            <div className="logo-mark" aria-hidden="true">
              {activeStore.logoUrl ? (
                <img src={activeStore.logoUrl} alt="" />
              ) : (
                activeStore.name.slice(0, 1).toUpperCase()
              )}
            </div>
            <div className="brand-meta">
              <div className="brand-title-row">
                <p className="brand-title">{activeStore.name}</p>
                {!liveMode && <span className="demo-pill">Demo</span>}
              </div>
              {liveMode && branches.length > 1 ? (
                <select
                  className="branch-select"
                  aria-label="Select branch"
                  value={activeBranchId}
                  onChange={(e) => void handleBranchChange(e.target.value)}
                >
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="branch-subtitle">{branchName}</p>
              )}
            </div>
          </div>

          <nav className="desktop-nav" aria-label="Primary">
            {navItems.map(({ id, label, Icon, badge }) => (
              <button
                key={id}
                type="button"
                aria-current={activeTab === id ? 'page' : undefined}
                className={`desktop-nav-btn ${activeTab === id ? 'is-active' : ''}`}
                onClick={() => setScreen(id)}
              >
                <Icon size={18} />
                {label}
                {badge > 0 && (
                  <span className="nav-count tabular">{badge > 99 ? '99+' : badge}</span>
                )}
              </button>
            ))}
          </nav>

          <button
            type="button"
            className="icon-btn"
            aria-label={`Open cart with ${cartCount} items`}
            onClick={() => setScreen('cart')}
          >
            <BagIcon size={18} />
            {cartCount > 0 && <span className="header-cart-badge tabular">{cartCount}</span>}
          </button>
        </div>
      </header>

      <main className={`main-content ${showMiniCart ? 'has-minicart' : ''}`}>
        {error && (
          <div className="banner banner-error" role="alert">
            <span>{error}</span>
            <button
              type="button"
              className="banner-close"
              aria-label="Dismiss error"
              onClick={() => setError(null)}
            >
              <CloseIcon size={14} />
            </button>
          </div>
        )}
        {notice && (
          <div className="banner banner-notice" role="status">
            <span>{notice}</span>
            <button
              type="button"
              className="banner-close"
              aria-label="Dismiss notice"
              onClick={() => setNotice(null)}
            >
              <CloseIcon size={14} />
            </button>
          </div>
        )}

        {screen === 'cart'
          ? renderCart()
          : screen === 'auth'
            ? renderAuth()
            : screen === 'checkout'
              ? renderCheckout()
              : screen === 'orders'
                ? renderOrders()
                : screen === 'orderDetail'
                  ? renderOrderDetail()
                  : screen === 'notifications'
                    ? renderNotifications()
                    : screen === 'product' && selectedProduct
                      ? renderProduct(selectedProduct)
                      : screen === 'success'
                        ? renderSuccess()
                        : renderHome()}
      </main>

      {screen === 'home' && activeOrder && (!liveMode || authedLive) && (
        <button
          type="button"
          className={`live-order-pill ${showMiniCart ? 'with-minicart' : ''}`}
          aria-label={`Active order ${activeOrder.orderNumber}, ${formatStatusLabel(activeOrder.status)}. View timeline`}
          onClick={() => void openOrderDetail(activeOrder.id)}
        >
          <span className="live-order-left">
            <span className="live-pulse-dot" aria-hidden="true" />
            <span className="live-order-copy tabular">
              #{activeOrder.orderNumber} · {formatStatusLabel(activeOrder.status)}
            </span>
          </span>
          <span className="live-order-cta">
            Track
            <ChevronRightIcon size={14} />
          </span>
        </button>
      )}

      {showMiniCart && (
        <button type="button" className="mini-cart-bar" onClick={() => setScreen('cart')}>
          <span>
            <span className="mini-cart-count tabular">
              {cartCount} {cartCount === 1 ? 'item' : 'items'}
            </span>
            <span className="mini-cart-total tabular">{formatMoney(cartSubtotal)}</span>
          </span>
          <span className="mini-cart-cta">
            View cart
            <ChevronRightIcon size={16} />
          </span>
        </button>
      )}

      <nav className="bottom-nav" aria-label="Mobile navigation">
        {navItems.map(({ id, label, Icon, badge }) => (
          <button
            key={id}
            type="button"
            aria-current={activeTab === id ? 'page' : undefined}
            aria-label={badge > 0 ? `${label}, ${badge}` : label}
            className={`bottom-nav-btn ${activeTab === id ? 'is-active' : ''}`}
            onClick={() => setScreen(id)}
          >
            <span className="bottom-nav-icon">
              <Icon size={20} />
              {badge > 0 && (
                <span className="bottom-nav-badge tabular">{badge > 99 ? '99+' : badge}</span>
              )}
            </span>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

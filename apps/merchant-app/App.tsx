import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  AlertIcon,
  BagIcon,
  CheckIcon,
  ChevronIcon,
  ClockIcon,
  CloseIcon,
  HistoryTabIcon,
  QueueTabIcon,
  RefreshIcon,
  SearchIcon,
  StoreTabIcon,
  TruckIcon,
} from './src/components/Icons';
import { StatusBadge, getStatusLabel } from './src/components/StatusBadge';
import {
  fetchOrders,
  getMerchantConfig,
  isMerchantApiConfigured,
  transitionOrder,
  type MerchantOrder,
} from './src/api';
import { colors, radius, space, tabular } from './src/theme';

type Tab = 'queue' | 'history' | 'branch';
type QueueFilter = 'All' | 'New' | 'In progress' | 'Ready';

const QUEUE_FILTERS: QueueFilter[] = ['All', 'New', 'In progress', 'Ready'];
const URGENT_PENDING_MINUTES = 15;

const demoOrders: MerchantOrder[] = [
  {
    id: 'demo-1',
    orderNumber: 'SS-1042',
    status: 'pending',
    fulfillmentMethod: 'pickup',
    paymentStatus: 'unpaid',
    totalMinor: 129900,
    currency: 'BDT',
    createdAt: new Date(Date.now() - 18 * 60_000).toISOString(),
  },
  {
    id: 'demo-2',
    orderNumber: 'SS-1041',
    status: 'pending',
    fulfillmentMethod: 'delivery',
    paymentStatus: 'unpaid',
    totalMinor: 248000,
    currency: 'BDT',
    createdAt: new Date(Date.now() - 6 * 60_000).toISOString(),
  },
  {
    id: 'demo-3',
    orderNumber: 'SS-1040',
    status: 'processing',
    fulfillmentMethod: 'delivery',
    paymentStatus: 'unpaid',
    totalMinor: 184000,
    currency: 'BDT',
    createdAt: new Date(Date.now() - 24 * 60_000).toISOString(),
  },
  {
    id: 'demo-4',
    orderNumber: 'SS-1039',
    status: 'ready_for_pickup',
    fulfillmentMethod: 'pickup',
    paymentStatus: 'unpaid',
    totalMinor: 87500,
    currency: 'BDT',
    createdAt: new Date(Date.now() - 36 * 60_000).toISOString(),
  },
  {
    id: 'demo-5',
    orderNumber: 'SS-1038',
    status: 'dispatched',
    fulfillmentMethod: 'delivery',
    paymentStatus: 'paid',
    totalMinor: 312000,
    currency: 'BDT',
    createdAt: new Date(Date.now() - 48 * 60_000).toISOString(),
  },
  {
    id: 'demo-6',
    orderNumber: 'SS-1035',
    status: 'completed',
    fulfillmentMethod: 'pickup',
    paymentStatus: 'paid',
    totalMinor: 94500,
    currency: 'BDT',
    createdAt: new Date(Date.now() - 140 * 60_000).toISOString(),
  },
];

const formatMoney = (minor: number, currency: string) =>
  `${currency} ${(minor / 100).toLocaleString('en-BD', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const minutesSince = (iso: string) =>
  Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));

const formatAge = (iso: string) => {
  const minutes = minutesSince(iso);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ago`;
};

const formatPaymentLabel = (order: MerchantOrder) => {
  if (order.paymentStatus === 'paid') return 'Paid';
  if (order.paymentStatus === 'refunded') return 'Refunded';
  return order.fulfillmentMethod === 'pickup' ? 'Pay at pickup' : 'Cash on delivery';
};

const getPrimaryAction = (
  order: MerchantOrder,
): { label: string; status: string; needsCode?: boolean } | null => {
  if (order.status === 'pending') return { label: 'Accept order', status: 'confirmed' };
  if (order.status === 'confirmed') return { label: 'Start preparing', status: 'processing' };
  if (order.status === 'processing') {
    return order.fulfillmentMethod === 'pickup'
      ? { label: 'Mark ready for pickup', status: 'ready_for_pickup' }
      : { label: 'Dispatch order', status: 'dispatched' };
  }
  if (order.status === 'ready_for_pickup' || order.status === 'dispatched') {
    return { label: 'Complete handover', status: 'completed', needsCode: true };
  }
  return null;
};

const canCancelOrder = (status: string) => status === 'pending' || status === 'confirmed';

export default function App() {
  const config = useMemo(getMerchantConfig, []);
  const configured = isMerchantApiConfigured(config);

  const [tab, setTab] = useState<Tab>('queue');
  const [orders, setOrders] = useState<MerchantOrder[]>(configured ? [] : demoOrders);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<QueueFilter>('All');
  const [query, setQuery] = useState('');
  const [density, setDensity] = useState<'comfortable' | 'compact'>('comfortable');
  const [stickyNext, setStickyNext] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [cancelConfirmId, setCancelConfirmId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [handoverCode, setHandoverCode] = useState<{
    orderNumber: string;
    code: string;
  } | null>(null);
  const [handoverInput, setHandoverInput] = useState('');

  const refresh = async () => {
    if (!configured) {
      setNotice('Demo mode is active. Connect EXPO_PUBLIC_* variables for live orders.');
      return;
    }
    setRefreshing(true);
    setError(null);
    try {
      setOrders(await fetchOrders(config));
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Could not load orders.');
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (configured) void refresh();
  }, [configured]);

  const showNotice = (message: string) => {
    setNotice(message);
    setError(null);
  };

  const findNextOrderId = (
    currentOrders: MerchantOrder[],
    completedOrderId: string,
  ): string | null => {
    const nextCandidate = currentOrders.find(
      (item) =>
        item.id !== completedOrderId &&
        !['completed', 'cancelled'].includes(item.status) &&
        item.orderNumber.toLowerCase().includes(query.trim().toLowerCase()) &&
        (filter === 'All' ||
          (filter === 'New' && item.status === 'pending') ||
          (filter === 'In progress' && ['confirmed', 'processing'].includes(item.status)) ||
          (filter === 'Ready' && ['ready_for_pickup', 'dispatched'].includes(item.status))),
    );
    return nextCandidate?.id ?? null;
  };

  const advance = async (
    order: MerchantOrder,
    nextStatus: string,
    options?: { handoverCode?: string; reason?: string },
  ) => {
    if (busyOrderId) return;
    setError(null);
    setNotice(null);

    if (!configured || !config.branchId) {
      const updatedOrders = orders.map((item) =>
        item.id === order.id ? { ...item, status: nextStatus } : item,
      );
      setOrders(updatedOrders);
      if (nextStatus === 'ready_for_pickup' || nextStatus === 'dispatched') {
        const synthetic = String(Math.floor(100000 + Math.random() * 900000));
        setHandoverCode({ orderNumber: order.orderNumber, code: synthetic });
      }
      setHandoverInput('');
      setCancelConfirmId(null);
      setCancelReason('');
      setExpandedId(stickyNext ? findNextOrderId(updatedOrders, order.id) : null);
      showNotice(
        `Demo: #${order.orderNumber} moved to ${getStatusLabel(nextStatus).toLowerCase()}.`,
      );
      return;
    }

    setBusyOrderId(order.id);
    try {
      const result = await transitionOrder(config, config.branchId, order.id, nextStatus, options);
      if (result.handoverCode) {
        setHandoverCode({ orderNumber: order.orderNumber, code: result.handoverCode });
      } else if (nextStatus === 'completed') {
        setHandoverCode(null);
      }
      setHandoverInput('');
      setCancelConfirmId(null);
      setCancelReason('');
      const freshOrders = await fetchOrders(config);
      setOrders(freshOrders);
      setExpandedId(stickyNext ? findNextOrderId(freshOrders, order.id) : null);
      showNotice(`#${order.orderNumber} updated to ${getStatusLabel(nextStatus).toLowerCase()}.`);
    } catch (reason: unknown) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Could not update order. Refresh the queue to verify its current status.',
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  const activeOrders = useMemo(
    () => orders.filter((order) => !['completed', 'cancelled'].includes(order.status)),
    [orders],
  );
  const historyOrders = useMemo(
    () => orders.filter((order) => ['completed', 'cancelled'].includes(order.status)),
    [orders],
  );

  const newCount = orders.filter((o) => o.status === 'pending').length;
  const inProgressCount = orders.filter((o) =>
    ['confirmed', 'processing'].includes(o.status),
  ).length;
  const readyCount = orders.filter((o) =>
    ['ready_for_pickup', 'dispatched'].includes(o.status),
  ).length;
  const completedCount = orders.filter((o) => o.status === 'completed').length;
  const completedVolumeMinor = orders
    .filter((o) => o.status === 'completed')
    .reduce((sum, o) => sum + o.totalMinor, 0);

  const filteredQueue = activeOrders.filter((order) => {
    const matchesQuery = order.orderNumber.toLowerCase().includes(query.trim().toLowerCase());
    if (!matchesQuery) return false;
    if (filter === 'New') return order.status === 'pending';
    if (filter === 'In progress') return ['confirmed', 'processing'].includes(order.status);
    if (filter === 'Ready') return ['ready_for_pickup', 'dispatched'].includes(order.status);
    return true;
  });

  const branchLabel = configured ? `Branch ${config.branchId?.slice(0, 8) ?? ''}` : 'Demo branch';

  const renderOrderCard = (order: MerchantOrder, allowActions: boolean) => {
    const isExpanded = expandedId === order.id;
    const isUpdating = busyOrderId === order.id;
    const isConfirmingCancel = cancelConfirmId === order.id;
    const action = allowActions ? getPrimaryAction(order) : null;
    const ageMin = minutesSince(order.createdAt);
    const isUrgent = order.status === 'pending' && ageMin >= URGENT_PENDING_MINUTES;
    const codeDigitsOnly = handoverInput.replace(/\D/g, '').slice(0, 6);

    const isCompact = density === 'compact' && !isExpanded;

    return (
      <View key={order.id} style={[styles.orderCard, isExpanded && styles.orderCardExpanded]}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: isExpanded }}
          accessibilityLabel={`Order ${order.orderNumber}, ${getStatusLabel(order.status)}, ${order.fulfillmentMethod}, ${formatMoney(order.totalMinor, order.currency)}`}
          onPress={() => {
            setCancelConfirmId(null);
            setCancelReason('');
            setHandoverInput('');
            setExpandedId(isExpanded ? null : order.id);
          }}
          style={({ pressed }) => [
            isCompact ? styles.compactOrderRow : styles.orderRow,
            pressed && styles.rowPressed,
          ]}
        >
          {isCompact ? (
            <>
              <View style={styles.compactLeft}>
                <View style={styles.compactTopLine}>
                  <Text style={styles.compactOrderNumber}>#{order.orderNumber}</Text>
                  <Text style={[styles.compactAge, tabular, isUrgent && styles.metaUrgent]}>
                    {formatAge(order.createdAt)}
                  </Text>
                </View>
                <Text style={styles.compactMetaLine} numberOfLines={1}>
                  {order.fulfillmentMethod === 'pickup' ? 'Pickup' : 'Delivery'} ·{' '}
                  {formatPaymentLabel(order)}
                </Text>
              </View>
              <View style={styles.compactRight}>
                <Text style={styles.compactTotal}>
                  {formatMoney(order.totalMinor, order.currency)}
                </Text>
                <StatusBadge status={order.status} />
              </View>
            </>
          ) : (
            <>
              <View style={styles.orderHeaderLine}>
                <Text style={styles.orderNumber}>#{order.orderNumber}</Text>
                <StatusBadge status={order.status} />
              </View>

              <View style={styles.orderMetaLine}>
                <View style={styles.metaChip}>
                  {order.fulfillmentMethod === 'pickup' ? (
                    <BagIcon color={colors.inkSecondary} size={13} />
                  ) : (
                    <TruckIcon color={colors.inkSecondary} size={13} />
                  )}
                  <Text style={styles.metaText}>
                    {order.fulfillmentMethod === 'pickup' ? 'Pickup' : 'Delivery'}
                  </Text>
                </View>
                <View style={styles.metaDot} />
                <View style={styles.metaChip}>
                  <ClockIcon color={isUrgent ? colors.amberText : colors.inkMuted} size={12} />
                  <Text style={[styles.metaText, tabular, isUrgent && styles.metaUrgent]}>
                    {formatAge(order.createdAt)}
                  </Text>
                </View>
              </View>

              <View style={styles.orderFooterLine}>
                <View style={styles.priceGroup}>
                  <Text style={styles.orderTotal}>
                    {formatMoney(order.totalMinor, order.currency)}
                  </Text>
                  <Text
                    style={[
                      styles.paymentTag,
                      order.paymentStatus === 'paid' && styles.paymentTagPaid,
                    ]}
                  >
                    {formatPaymentLabel(order)}
                  </Text>
                </View>
                {isUpdating ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <ChevronIcon
                    color={colors.inkMuted}
                    size={16}
                    direction={isExpanded ? 'up' : 'down'}
                  />
                )}
              </View>
            </>
          )}
        </Pressable>

        {isExpanded && (
          <View style={styles.drawer}>
            <View style={styles.detailGrid}>
              <View style={styles.detailRow}>
                <Text style={styles.detailKey}>Fulfillment</Text>
                <Text style={styles.detailVal}>
                  {order.fulfillmentMethod === 'pickup' ? 'Customer pickup' : 'Store delivery'}
                </Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.detailKey}>Payment state</Text>
                <Text style={styles.detailVal}>{formatPaymentLabel(order)}</Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.detailKey}>Created</Text>
                <Text style={[styles.detailVal, tabular]}>
                  {new Date(order.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </Text>
              </View>
            </View>

            {action?.needsCode && (
              <View style={styles.codeEntryBlock}>
                <Text style={styles.fieldLabel}>Customer 6-digit handover code</Text>
                <TextInput
                  value={codeDigitsOnly}
                  onChangeText={(text) => setHandoverInput(text.replace(/\D/g, '').slice(0, 6))}
                  keyboardType="number-pad"
                  maxLength={6}
                  placeholder="000000"
                  placeholderTextColor={colors.borderStrong}
                  accessibilityLabel="Enter 6-digit customer handover code"
                  style={styles.codeInput}
                />
                <Text style={styles.fieldHint}>
                  Verify the code with the customer before completing handover.
                </Text>
              </View>
            )}

            {action && !isConfirmingCancel && (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{
                  disabled:
                    Boolean(busyOrderId) ||
                    (Boolean(action.needsCode) && codeDigitsOnly.length !== 6),
                }}
                disabled={
                  Boolean(busyOrderId) || (Boolean(action.needsCode) && codeDigitsOnly.length !== 6)
                }
                onPress={() =>
                  void advance(
                    order,
                    action.status,
                    action.needsCode ? { handoverCode: codeDigitsOnly } : undefined,
                  )
                }
                style={({ pressed }) => [
                  styles.primaryBtn,
                  pressed && styles.primaryBtnPressed,
                  (Boolean(busyOrderId) ||
                    (Boolean(action.needsCode) && codeDigitsOnly.length !== 6)) &&
                    styles.btnDisabled,
                ]}
              >
                <Text style={styles.primaryBtnText}>{isUpdating ? 'Updating…' : action.label}</Text>
              </Pressable>
            )}

            {allowActions && canCancelOrder(order.status) && !isConfirmingCancel && (
              <Pressable
                accessibilityRole="button"
                onPress={() => setCancelConfirmId(order.id)}
                style={styles.secondaryDestructiveLink}
              >
                <Text style={styles.secondaryDestructiveText}>
                  {order.status === 'pending' ? 'Reject order' : 'Cancel order'}
                </Text>
              </Pressable>
            )}

            {isConfirmingCancel && (
              <View style={styles.confirmBox}>
                <Text style={styles.confirmTitle}>
                  {order.status === 'pending' ? 'Reject this order?' : 'Cancel this order?'}
                </Text>
                <TextInput
                  value={cancelReason}
                  onChangeText={setCancelReason}
                  placeholder="Optional reason (e.g. out of stock)"
                  placeholderTextColor={colors.inkMuted}
                  style={styles.reasonInput}
                />
                <View style={styles.confirmActions}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setCancelConfirmId(null);
                      setCancelReason('');
                    }}
                    style={styles.cancelDismissBtn}
                  >
                    <Text style={styles.cancelDismissText}>Keep order</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={Boolean(busyOrderId)}
                    onPress={() =>
                      void advance(order, 'cancelled', {
                        reason: cancelReason.trim() || undefined,
                      })
                    }
                    style={[styles.dangerBtn, Boolean(busyOrderId) && styles.btnDisabled]}
                  >
                    <Text style={styles.dangerBtnText}>
                      {order.status === 'pending' ? 'Confirm reject' : 'Confirm cancel'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}

            {!action && (
              <View style={styles.terminalRow}>
                <CheckIcon
                  color={order.status === 'completed' ? colors.greenText : colors.redText}
                  size={15}
                />
                <Text
                  style={[
                    styles.terminalText,
                    { color: order.status === 'completed' ? colors.greenText : colors.redText },
                  ]}
                >
                  {order.status === 'completed' ? 'Handover completed' : 'Order cancelled'}
                </Text>
              </View>
            )}
          </View>
        )}
      </View>
    );
  };

  const renderQueue = () => (
    <>
      <View style={styles.summaryStrip}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setFilter('New')}
          style={[styles.summaryCell, filter === 'New' && styles.summaryCellActive]}
        >
          <Text style={[styles.summaryValue, newCount > 0 && { color: colors.amberText }]}>
            {newCount}
          </Text>
          <Text style={styles.summaryLabel}>Pending</Text>
        </Pressable>
        <View style={styles.summaryDivider} />
        <Pressable
          accessibilityRole="button"
          onPress={() => setFilter('In progress')}
          style={[styles.summaryCell, filter === 'In progress' && styles.summaryCellActive]}
        >
          <Text style={styles.summaryValue}>{inProgressCount}</Text>
          <Text style={styles.summaryLabel}>Preparing</Text>
        </Pressable>
        <View style={styles.summaryDivider} />
        <Pressable
          accessibilityRole="button"
          onPress={() => setFilter('Ready')}
          style={[styles.summaryCell, filter === 'Ready' && styles.summaryCellActive]}
        >
          <Text style={[styles.summaryValue, readyCount > 0 && { color: colors.blueText }]}>
            {readyCount}
          </Text>
          <Text style={styles.summaryLabel}>Ready</Text>
        </Pressable>
      </View>

      {handoverCode && (
        <View style={styles.codeBanner} accessibilityLiveRegion="polite">
          <View style={styles.codeBannerTop}>
            <Text style={styles.codeBannerTitle}>Handover code · #{handoverCode.orderNumber}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss handover code"
              hitSlop={10}
              onPress={() => setHandoverCode(null)}
            >
              <CloseIcon color={colors.amberText} size={16} />
            </Pressable>
          </View>
          <Text style={styles.codeBannerValue}>
            {handoverCode.code.slice(0, 3)} {handoverCode.code.slice(3)}
          </Text>
          <Text style={styles.codeBannerHint}>
            Share once with the customer. Expires in 30 minutes and is not stored here after
            dismissal.
          </Text>
        </View>
      )}

      <View style={styles.searchRow}>
        <SearchIcon color={colors.inkMuted} size={17} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Find order number"
          placeholderTextColor={colors.inkMuted}
          returnKeyType="search"
          accessibilityLabel="Search orders by order number"
          style={styles.searchInput}
        />
        {query.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            hitSlop={10}
            onPress={() => setQuery('')}
          >
            <CloseIcon color={colors.inkMuted} size={15} />
          </Pressable>
        )}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {QUEUE_FILTERS.map((item) => {
          const selected = filter === item;
          const count =
            item === 'All'
              ? activeOrders.length
              : item === 'New'
                ? newCount
                : item === 'In progress'
                  ? inProgressCount
                  : readyCount;
          return (
            <Pressable
              key={item}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => setFilter(item)}
              style={[styles.filterPill, selected && styles.filterPillSelected]}
            >
              <Text style={[styles.filterText, selected && styles.filterTextSelected]}>{item}</Text>
              <Text style={[styles.filterCount, selected && styles.filterCountSelected]}>
                {count}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.toolbarRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: density === 'compact' }}
          onPress={() => setDensity((curr) => (curr === 'compact' ? 'comfortable' : 'compact'))}
          style={[styles.toolbarBtn, density === 'compact' && styles.toolbarBtnActive]}
        >
          <Text
            style={[styles.toolbarBtnText, density === 'compact' && styles.toolbarBtnTextActive]}
          >
            {density === 'compact' ? 'Density: Compact' : 'Density: Comfortable'}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: stickyNext }}
          onPress={() => setStickyNext((curr) => !curr)}
          style={[styles.toolbarBtn, stickyNext && styles.toolbarBtnActive]}
        >
          <Text style={[styles.toolbarBtnText, stickyNext && styles.toolbarBtnTextActive]}>
            {stickyNext ? 'Auto-next: On' : 'Auto-next: Off'}
          </Text>
        </Pressable>
      </View>

      {refreshing && (
        <View style={styles.inlineLoading}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.inlineLoadingText}>Syncing queue…</Text>
        </View>
      )}

      {!refreshing && filteredQueue.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>
            {query.trim()
              ? 'No matching orders'
              : activeOrders.length === 0
                ? 'Queue is clear'
                : `No ${filter.toLowerCase()} orders`}
          </Text>
          <Text style={styles.emptyBody}>
            {query.trim()
              ? `No active order matches "${query.trim()}". Search covers the latest 50 loaded orders.`
              : activeOrders.length === 0
                ? 'New customer orders will appear here automatically when you refresh.'
                : 'Try switching back to All orders to see the rest of your queue.'}
          </Text>
          {(query.trim() || filter !== 'All') && (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setQuery('');
                setFilter('All');
              }}
              style={styles.emptyActionBtn}
            >
              <Text style={styles.emptyActionText}>Reset filters</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <View style={styles.listStack}>
          {filteredQueue.map((order) => renderOrderCard(order, true))}
        </View>
      )}
    </>
  );

  const renderHistory = () => (
    <>
      <View style={styles.historySummary}>
        <View>
          <Text style={styles.historySummaryLabel}>Completed (loaded window)</Text>
          <Text style={styles.historySummaryValue}>{completedCount} orders</Text>
        </View>
        <View style={styles.historyRight}>
          <Text style={styles.historySummaryLabel}>Order total</Text>
          <Text style={styles.historySummaryValue}>
            {formatMoney(completedVolumeMinor, orders[0]?.currency ?? 'BDT')}
          </Text>
        </View>
      </View>

      {historyOrders.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>No completed orders yet</Text>
          <Text style={styles.emptyBody}>
            Completed and cancelled orders from the latest 50 loaded orders appear here.
          </Text>
        </View>
      ) : (
        <View style={styles.listStack}>
          {historyOrders.map((order) => renderOrderCard(order, false))}
        </View>
      )}
    </>
  );

  const renderBranch = () => (
    <View style={styles.branchPanel}>
      <Text style={styles.sectionHeading}>Workspace connection</Text>
      <View style={styles.kvCard}>
        <View style={styles.kvRow}>
          <Text style={styles.kvKey}>Mode</Text>
          <Text style={[styles.kvVal, { color: configured ? colors.greenText : colors.amberText }]}>
            {configured ? 'Live API' : 'Demo mode'}
          </Text>
        </View>
        <View style={styles.kvDivider} />
        <View style={styles.kvRow}>
          <Text style={styles.kvKey}>Tenant</Text>
          <Text style={styles.kvVal}>{config.tenantSlug ?? 'demo-tenant'}</Text>
        </View>
        <View style={styles.kvDivider} />
        <View style={styles.kvRow}>
          <Text style={styles.kvKey}>Branch ID</Text>
          <Text style={[styles.kvVal, tabular]}>{config.branchId ?? 'demo-branch'}</Text>
        </View>
        <View style={styles.kvDivider} />
        <View style={styles.kvRow}>
          <Text style={styles.kvKey}>Loaded orders</Text>
          <Text style={[styles.kvVal, tabular]}>{orders.length}</Text>
        </View>
      </View>

      {!configured && (
        <View style={styles.infoNote}>
          <AlertIcon color={colors.amberText} size={16} />
          <Text style={styles.infoNoteText}>
            Configure EXPO_PUBLIC_API_URL, EXPO_PUBLIC_TENANT_SLUG, EXPO_PUBLIC_BRANCH_ID, and
            EXPO_PUBLIC_ACCESS_TOKEN to connect this device to live branch orders.
          </Text>
        </View>
      )}

      <Pressable
        accessibilityRole="button"
        onPress={() => {
          setTab('queue');
          void refresh();
        }}
        style={({ pressed }) => [styles.primaryBtn, pressed && styles.primaryBtnPressed]}
      >
        <Text style={styles.primaryBtnText}>
          {configured ? 'Refresh live orders' : 'Return to demo queue'}
        </Text>
      </Pressable>
    </View>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.canvas} />
      <View style={styles.shell}>
        <View style={styles.header}>
          <View style={styles.brandBlock}>
            <View style={styles.logoMark}>
              <Text style={styles.logoGlyph}>S</Text>
            </View>
            <View>
              <Text style={styles.headerTitle}>
                {tab === 'queue' ? 'Order queue' : tab === 'history' ? 'History' : 'Branch'}
              </Text>
              <View style={styles.branchRow}>
                <Text style={styles.branchText}>{branchLabel}</Text>
                {!configured && (
                  <View style={styles.demoPill}>
                    <Text style={styles.demoPillText}>Demo</Text>
                  </View>
                )}
              </View>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh orders"
            onPress={() => void refresh()}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.rowPressed]}
          >
            <RefreshIcon color={colors.ink} size={18} />
          </Pressable>
        </View>

        {error && (
          <View style={styles.errorBanner} accessibilityLiveRegion="assertive">
            <AlertIcon color={colors.redText} size={16} />
            <Text style={styles.errorBannerText}>{error}</Text>
            <Pressable accessibilityRole="button" hitSlop={8} onPress={() => void refresh()}>
              <Text style={styles.errorAction}>Retry</Text>
            </Pressable>
          </View>
        )}

        {notice && !error && (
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
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {tab === 'queue' ? renderQueue() : tab === 'history' ? renderHistory() : renderBranch()}
        </ScrollView>

        <View style={styles.tabBar} accessibilityRole="tablist">
          {(
            [
              { id: 'queue', label: 'Queue', Icon: QueueTabIcon },
              { id: 'history', label: 'History', Icon: HistoryTabIcon },
              { id: 'branch', label: 'Branch', Icon: StoreTabIcon },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => setTab(id)}
                style={styles.tabItem}
              >
                <Icon color={active ? colors.primary : colors.inkMuted} size={20} />
                <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  shell: {
    flex: 1,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.md,
    backgroundColor: colors.canvas,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  brandBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  logoMark: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoGlyph: {
    color: colors.white,
    fontSize: 18,
    fontWeight: '800',
  },
  headerTitle: {
    color: colors.ink,
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  branchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: 1,
  },
  branchText: {
    color: colors.inkMuted,
    fontSize: 13,
    fontWeight: '500',
  },
  demoPill: {
    backgroundColor: colors.amberBg,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  demoPillText: {
    color: colors.amberText,
    fontSize: 11,
    fontWeight: '700',
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowPressed: {
    backgroundColor: colors.surfaceSubtle,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.lg,
    marginTop: space.md,
    padding: space.md,
    borderRadius: radius.sm,
    backgroundColor: colors.redBg,
  },
  errorBannerText: {
    flex: 1,
    color: colors.redText,
    fontSize: 13,
    fontWeight: '500',
  },
  errorAction: {
    color: colors.redText,
    fontSize: 13,
    fontWeight: '700',
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    marginHorizontal: space.lg,
    marginTop: space.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
  },
  noticeText: {
    flex: 1,
    color: colors.primary,
    fontSize: 13,
    fontWeight: '600',
  },
  scrollContent: {
    padding: space.lg,
    paddingBottom: space.xxxl,
    gap: space.md,
  },
  summaryStrip: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingVertical: space.sm,
  },
  summaryCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: space.sm,
    minHeight: 56,
    borderRadius: radius.sm,
    marginHorizontal: 4,
  },
  summaryCellActive: {
    backgroundColor: colors.surfaceSunken,
  },
  summaryDivider: {
    width: 1,
    backgroundColor: colors.border,
    marginVertical: space.sm,
  },
  summaryValue: {
    color: colors.ink,
    fontSize: 22,
    fontWeight: '700',
    ...tabular,
  },
  summaryLabel: {
    color: colors.inkMuted,
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  codeBanner: {
    backgroundColor: colors.amberBg,
    borderRadius: radius.md,
    padding: space.lg,
    gap: space.xs,
  },
  codeBannerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  codeBannerTitle: {
    color: colors.amberText,
    fontSize: 13,
    fontWeight: '700',
  },
  codeBannerValue: {
    color: colors.ink,
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: 3,
    marginVertical: 2,
    ...tabular,
  },
  codeBannerHint: {
    color: colors.amberText,
    fontSize: 12,
    lineHeight: 17,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    paddingHorizontal: space.md,
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: {
    flex: 1,
    color: colors.ink,
    fontSize: 15,
    paddingVertical: 10,
  },
  filterRow: {
    gap: space.sm,
    paddingVertical: 2,
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterPillSelected: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  filterText: {
    color: colors.inkSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  filterTextSelected: {
    color: colors.white,
  },
  filterCount: {
    color: colors.inkMuted,
    fontSize: 12,
    fontWeight: '600',
    ...tabular,
  },
  filterCountSelected: {
    color: '#D5DDD9',
  },
  inlineLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingVertical: space.sm,
  },
  inlineLoadingText: {
    color: colors.inkMuted,
    fontSize: 13,
  },
  listStack: {
    gap: space.sm + 2,
  },
  orderCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xs,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  orderCardExpanded: {
    borderColor: colors.borderStrong,
  },
  toolbarRow: {
    flexDirection: 'row',
    gap: space.sm,
  },
  toolbarBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.xs,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.sm,
  },
  toolbarBtnActive: {
    backgroundColor: colors.primarySoft,
    borderColor: '#C5DDD4',
  },
  toolbarBtnText: {
    color: colors.inkSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  toolbarBtnTextActive: {
    color: colors.primary,
  },
  compactOrderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
    minHeight: 60,
  },
  compactLeft: {
    flex: 1,
    gap: 2,
  },
  compactTopLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: space.sm,
  },
  compactOrderNumber: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '700',
    ...tabular,
  },
  compactAge: {
    color: colors.inkMuted,
    fontSize: 12,
  },
  compactMetaLine: {
    color: colors.inkMuted,
    fontSize: 12,
  },
  compactRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  compactTotal: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '700',
    ...tabular,
  },
  orderRow: {
    padding: space.lg,
    gap: space.sm,
  },
  orderHeaderLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  orderNumber: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '700',
    ...tabular,
  },
  orderMetaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metaDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: colors.borderStrong,
  },
  metaText: {
    color: colors.inkSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  metaUrgent: {
    color: colors.amberText,
    fontWeight: '700',
  },
  orderFooterLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: space.sm,
    marginTop: 2,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceSunken,
  },
  priceGroup: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: space.sm,
  },
  orderTotal: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '700',
    ...tabular,
  },
  paymentTag: {
    color: colors.inkMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  paymentTagPaid: {
    color: colors.greenText,
    fontWeight: '600',
  },
  drawer: {
    backgroundColor: colors.surfaceSubtle,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    padding: space.lg,
    gap: space.md,
  },
  detailGrid: {
    gap: space.sm,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  detailKey: {
    color: colors.inkMuted,
    fontSize: 13,
  },
  detailVal: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '600',
  },
  codeEntryBlock: {
    gap: 6,
  },
  fieldLabel: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '600',
  },
  codeInput: {
    minHeight: 50,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: 6,
    color: colors.ink,
    textAlign: 'center',
    ...tabular,
  },
  fieldHint: {
    color: colors.inkMuted,
    fontSize: 12,
    lineHeight: 16,
  },
  primaryBtn: {
    minHeight: 46,
    borderRadius: radius.sm,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  primaryBtnPressed: {
    backgroundColor: colors.primaryPressed,
  },
  btnDisabled: {
    opacity: 0.45,
  },
  primaryBtnText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '600',
  },
  secondaryDestructiveLink: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryDestructiveText: {
    color: colors.redText,
    fontSize: 14,
    fontWeight: '600',
  },
  confirmBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    padding: space.md,
    gap: space.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  confirmTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '700',
  },
  reasonInput: {
    minHeight: 42,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.md,
    color: colors.ink,
    fontSize: 14,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: space.sm,
  },
  cancelDismissBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSunken,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelDismissText: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '600',
  },
  dangerBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.sm,
    backgroundColor: colors.redText,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerBtnText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '600',
  },
  terminalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: space.sm,
  },
  terminalText: {
    fontSize: 14,
    fontWeight: '600',
  },
  emptyCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: space.xxl,
    alignItems: 'center',
    gap: space.sm,
  },
  emptyTitle: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '700',
  },
  emptyBody: {
    color: colors.inkMuted,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 320,
  },
  emptyActionBtn: {
    marginTop: space.sm,
    minHeight: 44,
    paddingHorizontal: space.lg,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSunken,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyActionText: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '600',
  },
  historySummary: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: space.lg,
  },
  historyRight: {
    alignItems: 'flex-end',
  },
  historySummaryLabel: {
    color: colors.inkMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  historySummaryValue: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: '700',
    marginTop: 2,
    ...tabular,
  },
  branchPanel: {
    gap: space.md,
  },
  sectionHeading: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '700',
  },
  kvCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
  },
  kvRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 48,
    gap: space.md,
  },
  kvDivider: {
    height: 1,
    backgroundColor: colors.surfaceSunken,
  },
  kvKey: {
    color: colors.inkMuted,
    fontSize: 14,
  },
  kvVal: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'right',
  },
  infoNote: {
    flexDirection: 'row',
    gap: space.sm,
    backgroundColor: colors.amberBg,
    borderRadius: radius.sm,
    padding: space.md,
    alignItems: 'flex-start',
  },
  infoNoteText: {
    flex: 1,
    color: colors.amberText,
    fontSize: 13,
    lineHeight: 19,
  },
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
  tabLabel: {
    color: colors.inkMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  tabLabelActive: {
    color: colors.primary,
  },
});

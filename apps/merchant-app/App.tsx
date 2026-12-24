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
import { fetchOrders, getMerchantConfig, transitionOrder, type MerchantOrder } from './src/api';

const demoOrders: MerchantOrder[] = [
  { id: 'demo-1', orderNumber: 'SS-1042', status: 'pending', fulfillmentMethod: 'pickup', paymentStatus: 'unpaid', totalMinor: 129900, currency: 'BDT', createdAt: new Date(Date.now() - 8 * 60_000).toISOString() },
  { id: 'demo-2', orderNumber: 'SS-1041', status: 'processing', fulfillmentMethod: 'delivery', paymentStatus: 'unpaid', totalMinor: 248000, currency: 'BDT', createdAt: new Date(Date.now() - 21 * 60_000).toISOString() },
  { id: 'demo-3', orderNumber: 'SS-1040', status: 'ready_for_pickup', fulfillmentMethod: 'pickup', paymentStatus: 'unpaid', totalMinor: 87500, currency: 'BDT', createdAt: new Date(Date.now() - 36 * 60_000).toISOString() },
  { id: 'demo-4', orderNumber: 'SS-1039', status: 'dispatched', fulfillmentMethod: 'delivery', paymentStatus: 'unpaid', totalMinor: 184000, currency: 'BDT', createdAt: new Date(Date.now() - 52 * 60_000).toISOString() },
];

type Filter = 'All' | 'New' | 'In progress' | 'Ready';
const filters: Filter[] = ['All', 'New', 'In progress', 'Ready'];
const money = (minor: number, currency: string) => `${currency} ${(minor / 100).toLocaleString('en-BD', { minimumFractionDigits: 2 })}`;
const timeAgo = (date: string) => {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 60_000));
  return minutes < 1 ? 'Just now' : minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} hr ago`;
};
const statusLabel = (status: string) => status.replaceAll('_', ' ');
const statusTone = (status: string) => status === 'pending' ? 'amber' : status === 'ready_for_pickup' || status === 'dispatched' ? 'blue' : status === 'completed' ? 'green' : 'teal';
const todayLabel = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase();

export default function App() {
  const config = useMemo(getMerchantConfig, []);
  const configured = Boolean(config.apiBaseUrl && config.tenantSlug && config.branchId && config.accessToken);
  const [orders, setOrders] = useState<MerchantOrder[]>(configured ? [] : demoOrders);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('All');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [handoverCode, setHandoverCode] = useState<string | null>(null);
  const [handoverInput, setHandoverInput] = useState('');

  const refresh = async () => {
    if (!configured) return;
    setBusy(true);
    setError(null);
    try { setOrders(await fetchOrders(config)); }
    catch (reason: unknown) { setError(reason instanceof Error ? reason.message : 'Could not load orders.'); }
    finally { setBusy(false); }
  };
  useEffect(() => { void refresh(); }, []);

  const advance = async (order: MerchantOrder, status: string, code?: string) => {
    if (!configured || !config.branchId) {
      setOrders((current) => current.map((item) => item.id === order.id ? { ...item, status } : item));
      setExpanded(null);
      return;
    }
    setBusy(true); setError(null);
    try {
      const result = await transitionOrder(config, config.branchId, order.id, status, code);
      setHandoverCode(result.handoverCode ?? null); setHandoverInput('');
      setOrders(await fetchOrders(config)); setExpanded(null);
    } catch (reason: unknown) { setError(reason instanceof Error ? reason.message : 'Could not update order.'); }
    finally { setBusy(false); }
  };

  const filtered = orders.filter((order) => {
    const matchesQuery = order.orderNumber.toLowerCase().includes(query.trim().toLowerCase());
    const matchesFilter = filter === 'All' || (filter === 'New' && order.status === 'pending') || (filter === 'In progress' && ['confirmed', 'processing'].includes(order.status)) || (filter === 'Ready' && ['ready_for_pickup', 'dispatched'].includes(order.status));
    return matchesQuery && matchesFilter;
  });
  const newCount = orders.filter((order) => order.status === 'pending').length;
  const activeCount = orders.filter((order) => ['confirmed', 'processing'].includes(order.status)).length;
  const completedToday = orders.filter((order) => order.status === 'completed').length;

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor={palette.canvas} />
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <View style={styles.topbar}>
          <View style={styles.brandMark}><Text style={styles.brandGlyph}>s</Text></View>
          <View style={styles.branchWrap}><Text style={styles.mutedSmall}>YOUR STORE</Text><Text style={styles.branch}>Dhanmondi branch⌄</Text></View>
          <Pressable accessibilityLabel="Notifications" style={styles.notification}><Text style={styles.bell}>♧</Text><View style={styles.notificationDot} /></Pressable>
          <View style={styles.avatar}><Text style={styles.avatarText}>AR</Text></View>
        </View>

        <View style={styles.greetingRow}>
          <View><Text style={styles.greeting}>Good morning, Ayesha</Text><Text style={styles.subheading}>Here’s what’s happening at your store today.</Text></View>
        </View>

        {!configured && <View style={styles.demoNotice}><View style={styles.demoDot} /><Text style={styles.demoText}>DEMO MODE</Text><Text style={styles.demoHint}>Sample orders · connect your API for live data</Text></View>}
        {error && <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text><Pressable onPress={() => void refresh()}><Text style={styles.retry}>Try again</Text></Pressable></View>}

        <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Today at a glance</Text><Text style={styles.date}>{todayLabel}</Text></View>
        <View style={styles.statsRow}>
          <View style={[styles.statCard, styles.statPrimary]}><View style={styles.statTop}><Text style={styles.statLabelPrimary}>NEW ORDERS</Text><View style={styles.statIconPrimary}><Text style={styles.statIconText}>＋</Text></View></View><Text style={styles.statValuePrimary}>{newCount}</Text><Text style={styles.statFootPrimary}>Need your attention</Text></View>
          <View style={styles.statCard}><View style={styles.statTop}><Text style={styles.statLabel}>IN PROGRESS</Text><View style={styles.statIcon}><Text style={styles.statIconTextMuted}>◷</Text></View></View><Text style={styles.statValue}>{activeCount}</Text><Text style={styles.statFoot}>Being prepared</Text></View>
        </View>
        <View style={styles.fulfilledCard}><View style={styles.fulfilledIcon}><Text style={styles.check}>✓</Text></View><View style={styles.fulfilledCopy}><Text style={styles.fulfilledTitle}>Orders completed today</Text><Text style={styles.fulfilledSub}>Nice work keeping things moving</Text></View><Text style={styles.fulfilledValue}>{completedToday}</Text></View>

        <View style={styles.queueHeader}><View><Text style={styles.sectionTitle}>Order queue</Text><Text style={styles.queueSub}>Stay on top of every order</Text></View><Pressable style={styles.refreshButton} onPress={() => void refresh()} accessibilityLabel="Refresh orders"><Text style={styles.refreshGlyph}>↻</Text></Pressable></View>
        <View style={styles.searchBox}><Text style={styles.searchIcon}>⌕</Text><TextInput value={query} onChangeText={setQuery} placeholder="Search order number" placeholderTextColor={palette.muted} style={styles.searchInput} returnKeyType="search" /></View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          {filters.map((item) => <Pressable key={item} onPress={() => setFilter(item)} style={[styles.filter, filter === item && styles.filterSelected]}><Text style={[styles.filterText, filter === item && styles.filterTextSelected]}>{item}{item === 'New' && newCount > 0 ? `  ${newCount}` : ''}</Text></Pressable>)}
        </ScrollView>
        {busy && <View style={styles.loading}><ActivityIndicator color={palette.teal} /><Text style={styles.loadingText}>Updating orders…</Text></View>}
        {handoverCode && <View style={styles.codePanel}><View style={styles.codeHead}><Text style={styles.codeTitle}>CUSTOMER HANDOVER CODE</Text><Pressable onPress={() => setHandoverCode(null)}><Text style={styles.dismiss}>Dismiss</Text></Pressable></View><Text style={styles.codeValue}>{handoverCode}</Text><Text style={styles.codeHint}>Share this once with the customer. It expires in 30 minutes.</Text></View>}
        {!busy && filtered.length === 0 && <View style={styles.empty}><Text style={styles.emptyIcon}>⌕</Text><Text style={styles.emptyTitle}>{query ? 'No matching orders' : filter === 'All' ? 'Your queue is clear' : `No ${filter.toLowerCase()} orders`}</Text><Text style={styles.emptyCopy}>{query ? 'Try another order number.' : 'New orders will appear here as soon as they arrive.'}</Text></View>}

        {filtered.map((order) => {
          const action = order.status === 'pending' ? { label: 'Accept order', status: 'confirmed' } : order.status === 'confirmed' ? { label: 'Start preparing', status: 'processing' } : order.status === 'processing' ? order.fulfillmentMethod === 'pickup' ? { label: 'Mark ready for pickup', status: 'ready_for_pickup' } : { label: 'Dispatch order', status: 'dispatched' } : order.status === 'ready_for_pickup' || order.status === 'dispatched' ? { label: 'Complete handover', status: 'completed' } : undefined;
          const needsCode = action?.status === 'completed';
          const isOpen = expanded === order.id;
          return <View key={order.id} style={styles.orderCard}>
            <Pressable onPress={() => setExpanded(isOpen ? null : order.id)} style={styles.orderMain}>
              <View style={styles.orderTitleRow}><Text style={styles.orderNumber}>#{order.orderNumber}</Text><View style={[styles.badge, statusTone(order.status) === 'amber' ? styles.badge_amber : statusTone(order.status) === 'blue' ? styles.badge_blue : statusTone(order.status) === 'green' ? styles.badge_green : styles.badge_teal]}><Text style={[styles.badgeText, statusTone(order.status) === 'amber' ? styles.badgeText_amber : statusTone(order.status) === 'blue' ? styles.badgeText_blue : statusTone(order.status) === 'green' ? styles.badgeText_green : styles.badgeText_teal]}>{statusLabel(order.status)}</Text></View></View>
              <View style={styles.orderInfoRow}><Text style={styles.orderInfo}>{order.fulfillmentMethod === 'pickup' ? '⌖  Pickup' : '↗  Delivery'}</Text><View style={styles.infoBullet} /><Text style={styles.orderInfo}>{timeAgo(order.createdAt)}</Text></View>
              <View style={styles.orderBottom}><Text style={styles.orderTotal}>{money(order.totalMinor, order.currency)}</Text><Text style={styles.payment}>{order.paymentStatus === 'paid' ? 'PAID' : 'CASH ON DELIVERY'}</Text><Text style={[styles.chevron, isOpen && styles.chevronOpen]}>⌄</Text></View>
            </Pressable>
            {isOpen && <View style={styles.orderDetails}><View style={styles.detailLine}><Text style={styles.detailLabel}>Fulfillment</Text><Text style={styles.detailValue}>{order.fulfillmentMethod === 'pickup' ? 'Customer pickup' : 'Delivery'}</Text></View><View style={styles.detailLine}><Text style={styles.detailLabel}>Payment</Text><Text style={styles.detailValue}>{order.paymentStatus === 'paid' ? 'Paid' : 'Cash on delivery'}</Text></View>{needsCode && <TextInput value={handoverInput} onChangeText={setHandoverInput} keyboardType="number-pad" maxLength={6} placeholder="Enter 6-digit customer code" placeholderTextColor={palette.muted} style={styles.codeInput} />}{action ? <Pressable style={[styles.actionButton, busy && styles.actionDisabled]} disabled={busy || (needsCode && handoverInput.length !== 6)} onPress={() => void advance(order, action.status, needsCode ? handoverInput : undefined)}><Text style={styles.actionText}>{action.label}  <Text style={styles.actionArrow}>→</Text></Text></Pressable> : <View style={styles.doneBanner}><Text style={styles.doneText}>✓  Order complete</Text></View>}</View>}
          </View>;
        })}

        <View style={styles.tip}><View style={styles.tipSparkle}><Text style={styles.tipSparkleText}>✦</Text></View><View style={styles.tipCopy}><Text style={styles.tipTitle}>A little tip</Text><Text style={styles.tipText}>Keep your queue moving by accepting new orders as soon as you can.</Text></View></View>
        <View style={styles.bottomNav}><View style={styles.navItem}><Text style={styles.navIconActive}>▦</Text><Text style={styles.navLabelActive}>Overview</Text></View><View style={styles.navItem}><Text style={styles.navIcon}>▤</Text><Text style={styles.navLabel}>Orders</Text></View><View style={styles.navItem}><Text style={styles.navIcon}>▣</Text><Text style={styles.navLabel}>Products</Text></View><View style={styles.navItem}><Text style={styles.navIcon}>☰</Text><Text style={styles.navLabel}>More</Text></View></View>
      </ScrollView>
    </SafeAreaView>
  );
}

const palette = { canvas: '#f6f8f7', paper: '#ffffff', ink: '#172923', muted: '#84928c', teal: '#13745e', deep: '#0f5f4c', line: '#e8eeea', pale: '#eaf5ef' };
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.canvas }, page: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 20, maxWidth: 620, width: '100%', alignSelf: 'center' },
  topbar: { height: 58, flexDirection: 'row', alignItems: 'center', gap: 11 }, brandMark: { width: 40, height: 40, borderRadius: 14, backgroundColor: palette.teal, justifyContent: 'center', alignItems: 'center' }, brandGlyph: { fontSize: 26, color: '#fff', fontWeight: '900', fontStyle: 'italic' }, branchWrap: { flex: 1 }, mutedSmall: { fontSize: 9, fontWeight: '800', letterSpacing: 1.1, color: palette.muted }, branch: { fontSize: 13, fontWeight: '700', color: palette.ink, marginTop: 3 }, notification: { width: 38, height: 38, borderWidth: 1, borderColor: palette.line, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.paper }, bell: { color: palette.ink, fontSize: 19 }, notificationDot: { position: 'absolute', right: 8, top: 7, width: 7, height: 7, borderRadius: 4, backgroundColor: '#f59e0b' }, avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#f0dfcb', alignItems: 'center', justifyContent: 'center' }, avatarText: { fontSize: 11, fontWeight: '800', color: '#78593e' },
  greetingRow: { marginTop: 20, marginBottom: 15 }, greeting: { fontSize: 25, lineHeight: 31, letterSpacing: -0.7, fontWeight: '800', color: palette.ink }, subheading: { marginTop: 5, fontSize: 12, color: palette.muted }, demoNotice: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff8e8', borderColor: '#f4e6c2', borderWidth: 1, borderRadius: 12, paddingHorizontal: 11, paddingVertical: 9, marginBottom: 19, gap: 7 }, demoDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#d58a17' }, demoText: { color: '#8b5a0c', fontSize: 9, letterSpacing: 0.6, fontWeight: '900' }, demoHint: { flex: 1, color: '#94784c', fontSize: 10 }, errorBox: { padding: 12, borderRadius: 12, backgroundColor: '#fff0ee', flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 14 }, errorText: { color: '#a8382d', fontSize: 12, flex: 1 }, retry: { color: '#a8382d', fontWeight: '800', fontSize: 12 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 11 }, sectionTitle: { fontSize: 17, fontWeight: '800', letterSpacing: -0.25, color: palette.ink }, date: { fontSize: 9, fontWeight: '800', letterSpacing: 0.7, color: palette.muted }, statsRow: { flexDirection: 'row', gap: 10 }, statCard: { flex: 1, minHeight: 125, borderRadius: 17, padding: 14, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line }, statPrimary: { backgroundColor: palette.teal, borderColor: palette.teal }, statTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, statLabel: { color: palette.muted, fontWeight: '800', fontSize: 9, letterSpacing: 0.7 }, statLabelPrimary: { color: '#c8e5db', fontWeight: '800', fontSize: 9, letterSpacing: 0.7 }, statIcon: { width: 27, height: 27, borderRadius: 9, backgroundColor: '#f2f6f3', alignItems: 'center', justifyContent: 'center' }, statIconPrimary: { width: 27, height: 27, borderRadius: 9, backgroundColor: '#ffffff25', alignItems: 'center', justifyContent: 'center' }, statIconText: { color: '#fff', fontSize: 18, lineHeight: 23 }, statIconTextMuted: { color: palette.teal, fontWeight: '700', fontSize: 16 }, statValue: { color: palette.ink, fontWeight: '800', fontSize: 32, marginTop: 7 }, statValuePrimary: { color: '#fff', fontWeight: '800', fontSize: 32, marginTop: 7 }, statFoot: { color: palette.muted, fontSize: 10, marginTop: 2 }, statFootPrimary: { color: '#c8e5db', fontSize: 10, marginTop: 2 }, fulfilledCard: { marginTop: 10, backgroundColor: palette.paper, minHeight: 66, borderRadius: 15, borderWidth: 1, borderColor: palette.line, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 10 }, fulfilledIcon: { width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#edf7ef' }, check: { color: '#488a58', fontWeight: '900', fontSize: 17 }, fulfilledCopy: { flex: 1 }, fulfilledTitle: { fontWeight: '700', color: palette.ink, fontSize: 12 }, fulfilledSub: { fontSize: 10, color: palette.muted, marginTop: 3 }, fulfilledValue: { fontSize: 21, fontWeight: '800', color: palette.ink, paddingHorizontal: 6 },
  queueHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 26, marginBottom: 12 }, queueSub: { fontSize: 11, color: palette.muted, marginTop: 4 }, refreshButton: { width: 36, height: 36, borderRadius: 12, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.paper, justifyContent: 'center', alignItems: 'center' }, refreshGlyph: { color: palette.teal, fontSize: 21, fontWeight: '600' }, searchBox: { height: 43, borderRadius: 13, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 }, searchIcon: { fontSize: 22, color: palette.muted, marginRight: 8, transform: [{ rotate: '-20deg' }] }, searchInput: { flex: 1, paddingVertical: 0, fontSize: 12, color: palette.ink }, filters: { gap: 7, paddingTop: 12, paddingBottom: 12 }, filter: { borderWidth: 1, borderColor: palette.line, backgroundColor: palette.paper, borderRadius: 20, paddingHorizontal: 13, paddingVertical: 8 }, filterSelected: { backgroundColor: '#e5f2eb', borderColor: '#c8e3d3' }, filterText: { color: '#728078', fontSize: 10, fontWeight: '700' }, filterTextSelected: { color: palette.deep }, loading: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, padding: 15 }, loadingText: { color: palette.muted, fontSize: 11 },
  orderCard: { backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, borderRadius: 16, marginBottom: 9, overflow: 'hidden' }, orderMain: { padding: 14 }, orderTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, orderNumber: { color: palette.ink, fontSize: 14, fontWeight: '800' }, badge: { borderRadius: 20, paddingVertical: 5, paddingHorizontal: 9 }, badge_amber: { backgroundColor: '#fff4df' }, badge_teal: { backgroundColor: '#e6f4ee' }, badge_blue: { backgroundColor: '#eaf1fa' }, badge_green: { backgroundColor: '#e7f4e9' }, badgeText: { fontSize: 9, fontWeight: '800', textTransform: 'capitalize' }, badgeText_amber: { color: '#a36a0e' }, badgeText_teal: { color: '#21785e' }, badgeText_blue: { color: '#426f9e' }, badgeText_green: { color: '#3d8050' }, orderInfoRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 }, orderInfo: { color: palette.muted, fontSize: 10, textTransform: 'capitalize' }, infoBullet: { width: 3, height: 3, backgroundColor: '#b7c0bb', borderRadius: 2 }, orderBottom: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#f0f3f1', marginTop: 11, paddingTop: 10 }, orderTotal: { color: palette.ink, fontSize: 13, fontWeight: '800' }, payment: { color: '#86958d', fontSize: 8, fontWeight: '800', letterSpacing: 0.4, marginLeft: 9 }, chevron: { marginLeft: 'auto', color: '#9aa69f', fontSize: 18 }, chevronOpen: { transform: [{ rotate: '180deg' }] }, orderDetails: { backgroundColor: '#fbfcfb', paddingHorizontal: 14, paddingTop: 10, paddingBottom: 13, borderTopWidth: 1, borderTopColor: '#edf1ee', gap: 9 }, detailLine: { flexDirection: 'row', justifyContent: 'space-between' }, detailLabel: { color: palette.muted, fontSize: 10 }, detailValue: { color: palette.ink, fontWeight: '700', fontSize: 10, textTransform: 'capitalize' }, codeInput: { height: 42, borderRadius: 11, borderWidth: 1, borderColor: '#dce5df', paddingHorizontal: 12, backgroundColor: '#fff', color: palette.ink, fontSize: 12 }, actionButton: { minHeight: 43, borderRadius: 12, backgroundColor: palette.teal, alignItems: 'center', justifyContent: 'center', marginTop: 2 }, actionDisabled: { opacity: 0.5 }, actionText: { color: '#fff', fontSize: 12, fontWeight: '800' }, actionArrow: { fontSize: 15 }, doneBanner: { borderRadius: 11, backgroundColor: '#e8f5eb', padding: 11 }, doneText: { color: '#397c4c', fontWeight: '800', textAlign: 'center', fontSize: 11 },
  codePanel: { backgroundColor: '#fff8e5', borderWidth: 1, borderColor: '#f1dfb1', borderRadius: 14, padding: 14, marginBottom: 11 }, codeHead: { flexDirection: 'row', justifyContent: 'space-between' }, codeTitle: { color: '#89621c', fontSize: 9, letterSpacing: 0.7, fontWeight: '900' }, dismiss: { color: '#89621c', fontWeight: '700', fontSize: 10 }, codeValue: { color: '#89621c', fontWeight: '900', fontSize: 29, letterSpacing: 7, marginTop: 5 }, codeHint: { color: '#977c4e', fontSize: 10 }, empty: { alignItems: 'center', padding: 24, borderWidth: 1, borderColor: palette.line, borderRadius: 15, backgroundColor: palette.paper }, emptyIcon: { color: '#9fb0a6', fontSize: 28 }, emptyTitle: { color: palette.ink, fontSize: 13, fontWeight: '800', marginTop: 7 }, emptyCopy: { color: palette.muted, textAlign: 'center', fontSize: 10, marginTop: 5 }, tip: { flexDirection: 'row', gap: 10, backgroundColor: '#edf5ef', borderRadius: 14, padding: 13, marginTop: 8, marginBottom: 17 }, tipSparkle: { width: 29, height: 29, borderRadius: 10, backgroundColor: '#dcecdf', alignItems: 'center', justifyContent: 'center' }, tipSparkleText: { color: palette.teal, fontSize: 16 }, tipCopy: { flex: 1 }, tipTitle: { color: palette.deep, fontSize: 11, fontWeight: '800' }, tipText: { color: '#668073', fontSize: 10, lineHeight: 15, marginTop: 3 },
  bottomNav: { height: 64, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, borderRadius: 17 }, navItem: { alignItems: 'center', gap: 3, minWidth: 48 }, navIcon: { color: '#9ba8a1', fontSize: 17 }, navIconActive: { color: palette.teal, fontSize: 17 }, navLabel: { color: '#9ba8a1', fontSize: 8, fontWeight: '700' }, navLabelActive: { color: palette.teal, fontSize: 8, fontWeight: '800' },
});

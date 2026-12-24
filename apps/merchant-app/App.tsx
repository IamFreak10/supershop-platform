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
import { fetchOrders, getMerchantConfig, transitionOrder, type MerchantOrder } from './src/api';

const demoOrders: MerchantOrder[] = [
  {
    id: 'demo-1',
    orderNumber: 'ORD-DEMO-1042',
    status: 'pending',
    fulfillmentMethod: 'pickup',
    paymentStatus: 'unpaid',
    totalMinor: 129900,
    currency: 'BDT',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'demo-2',
    orderNumber: 'ORD-DEMO-1041',
    status: 'processing',
    fulfillmentMethod: 'delivery',
    paymentStatus: 'unpaid',
    totalMinor: 248000,
    currency: 'BDT',
    createdAt: new Date().toISOString(),
  },
];
const nextAction: Record<string, { label: string; status: string } | undefined> = {
  pending: { label: 'Accept order', status: 'confirmed' },
  confirmed: { label: 'Start picking', status: 'processing' },
};
const money = (minor: number, currency: string) => `${currency} ${(minor / 100).toFixed(2)}`;

export default function App() {
  const config = useMemo(getMerchantConfig, []);
  const configured = Boolean(
    config.apiBaseUrl && config.tenantSlug && config.branchId && config.accessToken,
  );
  const [orders, setOrders] = useState<MerchantOrder[]>(configured ? [] : demoOrders);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [handoverCode, setHandoverCode] = useState<string | null>(null);
  const [handoverInput, setHandoverInput] = useState('');
  const refresh = async () => {
    if (!configured) return;
    setBusy(true);
    setError(null);
    try {
      setOrders(await fetchOrders(config));
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Could not load orders.');
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void refresh();
  }, []);
  const advance = async (order: MerchantOrder, status: string, code?: string) => {
    if (!configured || !config.branchId) {
      setOrders((current) =>
        current.map((item) => (item.id === order.id ? { ...item, status } : item)),
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await transitionOrder(config, config.branchId, order.id, status, code);
      setHandoverCode(result.handoverCode ?? null);
      setHandoverInput('');
      await refresh();
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Could not update order.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.eyebrow}>MERCHANT FULFILLMENT</Text>
        <Text style={styles.title}>Order queue</Text>
        <Text style={styles.subtitle}>
          {configured ? 'Live branch orders' : 'Demo queue · configure API variables for live data'}
        </Text>
        {busy && <ActivityIndicator color="#0f766e" />}
        {error && <Text style={styles.error}>{error}</Text>}
        {handoverCode && (
          <View style={styles.code}>
            <Text style={styles.codeLabel}>Handover code</Text>
            <Text style={styles.codeValue}>{handoverCode}</Text>
            <Text>Share once with the customer. Expires in 30 minutes.</Text>
          </View>
        )}
        {orders.length === 0 && !busy && (
          <Text style={styles.empty}>No orders in this branch.</Text>
        )}
        {orders.map((order) => {
          const action =
            nextAction[order.status] ??
            (order.status === 'processing'
              ? order.fulfillmentMethod === 'pickup'
                ? { label: 'Mark ready for pickup', status: 'ready_for_pickup' }
                : { label: 'Dispatch order', status: 'dispatched' }
              : order.status === 'ready_for_pickup' || order.status === 'dispatched'
                ? { label: 'Complete handover', status: 'completed' }
                : undefined);
          const needsCode = action?.status === 'completed';
          return (
            <View key={order.id} style={styles.card}>
              <View style={styles.row}>
                <Text style={styles.orderNumber}>{order.orderNumber}</Text>
                <Text style={styles.status}>{order.status.replaceAll('_', ' ')}</Text>
              </View>
              <Text style={styles.meta}>
                {order.fulfillmentMethod} · {order.paymentStatus} ·{' '}
                {money(order.totalMinor, order.currency)}
              </Text>
              {needsCode && (
                <TextInput
                  value={handoverInput}
                  onChangeText={setHandoverInput}
                  keyboardType="number-pad"
                  maxLength={6}
                  placeholder="6-digit handover code"
                  style={styles.codeInput}
                />
              )}
              {action && (
                <Pressable
                  style={styles.button}
                  disabled={busy || (needsCode && handoverInput.length !== 6)}
                  onPress={() =>
                    void advance(order, action.status, needsCode ? handoverInput : undefined)
                  }
                >
                  <Text style={styles.buttonText}>{action.label}</Text>
                </Pressable>
              )}
            </View>
          );
        })}
        <Pressable style={styles.refresh} onPress={() => void refresh()}>
          <Text style={styles.refreshText}>Refresh queue</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f4f7f6' },
  container: { padding: 24, gap: 14 },
  eyebrow: { color: '#0f766e', fontWeight: '800', letterSpacing: 1.2 },
  title: { fontSize: 32, fontWeight: '800', color: '#102a2a' },
  subtitle: { color: '#607575', marginBottom: 8 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 18,
    gap: 12,
    shadowColor: '#164e63',
    shadowOpacity: 0.08,
    shadowRadius: 12,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  orderNumber: { fontWeight: '800', fontSize: 17, color: '#102a2a' },
  status: {
    backgroundColor: '#d9f3ed',
    color: '#0f766e',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    textTransform: 'capitalize',
  },
  meta: { color: '#607575' },
  button: { backgroundColor: '#0f766e', padding: 12, borderRadius: 12, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '800' },
  refresh: { padding: 14, alignItems: 'center' },
  refreshText: { color: '#0f766e', fontWeight: '700' },
  empty: { color: '#607575', paddingVertical: 30, textAlign: 'center' },
  error: { color: '#b42318' },
  code: { backgroundColor: '#fff7d6', borderRadius: 16, padding: 18, gap: 5 },
  codeLabel: { color: '#8a5b00', fontWeight: '700' },
  codeValue: { fontSize: 32, fontWeight: '900', letterSpacing: 5, color: '#8a5b00' },
  codeInput: {
    borderWidth: 1,
    borderColor: '#b8cfca',
    borderRadius: 10,
    padding: 12,
    color: '#102a2a',
    backgroundColor: '#f8fffd',
  },
});

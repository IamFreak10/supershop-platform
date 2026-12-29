import { StyleSheet, Text, View } from 'react-native';
import { formatStatusLabel } from '../helpers';
import { colors, radius, space, tabular } from '../theme';
import type { OrderStatusHistoryItem } from '../types';

const STATUS_MAP: Record<string, { label: string; text: string; bg: string; step: number }> = {
  pending: { label: 'Pending', text: colors.amberText, bg: colors.amberBg, step: 0 },
  confirmed: { label: 'Confirmed', text: colors.primary, bg: colors.primarySoft, step: 1 },
  processing: { label: 'Preparing', text: colors.primary, bg: colors.primarySoft, step: 2 },
  ready_for_pickup: {
    label: 'Ready for pickup',
    text: colors.blueText,
    bg: colors.blueBg,
    step: 3,
  },
  dispatched: { label: 'Out for delivery', text: colors.blueText, bg: colors.blueBg, step: 3 },
  completed: { label: 'Completed', text: colors.greenText, bg: colors.greenBg, step: 4 },
  cancelled: { label: 'Cancelled', text: colors.redText, bg: colors.redBg, step: -1 },
};

export function StatusBadge({ status }: { status: string }) {
  const tone = STATUS_MAP[status] ?? {
    label: status.replaceAll('_', ' '),
    text: colors.inkSecondary,
    bg: colors.surfaceSunken,
    step: 0,
  };
  return (
    <View style={[styles.badge, { backgroundColor: tone.bg }]}>
      <View style={[styles.dot, { backgroundColor: tone.text }]} />
      <Text style={[styles.label, { color: tone.text }]}>{tone.label}</Text>
    </View>
  );
}

export function OrderTimeline({
  status,
  fulfillmentMethod,
  history,
}: {
  status: string;
  fulfillmentMethod: string;
  history?: OrderStatusHistoryItem[];
}) {
  const currentStep = STATUS_MAP[status]?.step ?? 0;

  const steps = [
    'Placed',
    'Confirmed',
    'Preparing',
    fulfillmentMethod === 'pickup' ? 'Ready' : 'On the way',
    'Done',
  ];

  return (
    <View style={styles.timeline}>
      {currentStep === -1 ? (
        <View style={styles.cancelledBar}>
          <Text style={styles.cancelledText}>This order was cancelled.</Text>
        </View>
      ) : (
        <View style={styles.trackRow}>
          {steps.map((label, idx) => {
            const done = idx <= currentStep;
            return (
              <View key={label} style={styles.stepWrap}>
                <View style={styles.nodeLine}>
                  {idx > 0 && (
                    <View
                      style={[
                        styles.line,
                        idx <= currentStep ? styles.lineDone : styles.linePending,
                      ]}
                    />
                  )}
                  <View style={[styles.node, done ? styles.nodeDone : styles.nodePending]} />
                  {idx < steps.length - 1 && (
                    <View
                      style={[
                        styles.line,
                        idx < currentStep ? styles.lineDone : styles.linePending,
                      ]}
                    />
                  )}
                </View>
                <Text style={[styles.stepLabel, done && styles.stepLabelDone]} numberOfLines={1}>
                  {label}
                </Text>
              </View>
            );
          })}
        </View>
      )}

      {history && history.length > 0 && (
        <View style={styles.eventList}>
          {history.map((event, idx) => (
            <View key={event.id} style={styles.eventRow}>
              <View style={styles.eventRail}>
                <View
                  style={[
                    styles.eventDot,
                    idx === history.length - 1 ? styles.eventDotLatest : undefined,
                  ]}
                />
                {idx < history.length - 1 && <View style={styles.eventLine} />}
              </View>
              <View style={styles.eventBody}>
                <View style={styles.eventHeader}>
                  <Text style={styles.eventTitle}>{formatStatusLabel(event.toStatus)}</Text>
                  <Text style={styles.eventTime}>
                    {new Date(event.createdAt).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Text>
                </View>
                {event.reason ? <Text style={styles.eventReason}>{event.reason}</Text> : null}
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: space.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  label: { fontSize: 12, fontWeight: '600' },
  timeline: { paddingTop: space.sm },
  trackRow: { flexDirection: 'row', alignItems: 'flex-start' },
  stepWrap: { flex: 1, alignItems: 'center', gap: 5 },
  nodeLine: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  node: { width: 10, height: 10, borderRadius: 5 },
  nodeDone: { backgroundColor: colors.primary },
  nodePending: { backgroundColor: colors.borderStrong },
  line: { flex: 1, height: 2 },
  lineDone: { backgroundColor: colors.primary },
  linePending: { backgroundColor: colors.border },
  stepLabel: { fontSize: 11, color: colors.inkMuted, fontWeight: '500' },
  stepLabelDone: { color: colors.ink, fontWeight: '600' },
  cancelledBar: {
    backgroundColor: colors.redBg,
    borderRadius: radius.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    marginTop: space.xs,
  },
  cancelledText: { color: colors.redText, fontSize: 13, fontWeight: '500' },
  eventList: { marginTop: space.lg, gap: 0 },
  eventRow: { flexDirection: 'row', gap: space.md },
  eventRail: { width: 12, alignItems: 'center' },
  eventDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.borderStrong,
    marginTop: 5,
  },
  eventDotLatest: { backgroundColor: colors.primary },
  eventLine: { width: 1.5, flex: 1, minHeight: 22, backgroundColor: colors.border, marginTop: 3 },
  eventBody: { flex: 1, paddingBottom: space.md, gap: 2 },
  eventHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: space.sm,
  },
  eventTitle: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  eventTime: { color: colors.inkMuted, fontSize: 11, ...tabular },
  eventReason: { color: colors.inkSecondary, fontSize: 12, lineHeight: 17 },
});

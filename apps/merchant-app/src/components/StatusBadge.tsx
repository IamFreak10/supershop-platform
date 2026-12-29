import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from '../theme';

type StatusTone = {
  label: string;
  text: string;
  bg: string;
};

const STATUS_MAP: Record<string, StatusTone> = {
  pending: { label: 'Pending', text: colors.amberText, bg: colors.amberBg },
  confirmed: { label: 'Confirmed', text: colors.primary, bg: colors.primarySoft },
  processing: { label: 'Preparing', text: colors.primary, bg: colors.primarySoft },
  ready_for_pickup: { label: 'Ready for pickup', text: colors.blueText, bg: colors.blueBg },
  dispatched: { label: 'Out for delivery', text: colors.blueText, bg: colors.blueBg },
  completed: { label: 'Completed', text: colors.greenText, bg: colors.greenBg },
  cancelled: { label: 'Cancelled', text: colors.redText, bg: colors.redBg },
};

export function getStatusLabel(status: string): string {
  return STATUS_MAP[status]?.label ?? status.replaceAll('_', ' ');
}

export function StatusBadge({ status }: { status: string }) {
  const tone = STATUS_MAP[status] ?? {
    label: status.replaceAll('_', ' '),
    text: colors.inkSecondary,
    bg: colors.surfaceSunken,
  };

  return (
    <View
      style={[styles.badge, { backgroundColor: tone.bg }]}
      accessibilityLabel={`Status: ${tone.label}`}
    >
      <View style={[styles.dot, { backgroundColor: tone.text }]} />
      <Text style={[styles.label, { color: tone.text }]}>{tone.label}</Text>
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
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
  },
});

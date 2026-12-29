import { StyleSheet, View } from 'react-native';

type IconProps = {
  color: string;
  size?: number;
};

/** Minimal geometric icons built with RN primitives — zero external dependencies. */
export function SearchIcon({ color, size = 18 }: IconProps) {
  const ring = Math.round(size * 0.66);
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <View
        style={{
          width: ring,
          height: ring,
          borderRadius: ring / 2,
          borderWidth: 1.75,
          borderColor: color,
          position: 'absolute',
          top: 1,
          left: 1,
        }}
      />
      <View
        style={{
          width: Math.round(size * 0.34),
          height: 1.75,
          backgroundColor: color,
          borderRadius: 1,
          position: 'absolute',
          bottom: 2,
          right: 1,
          transform: [{ rotate: '45deg' }],
        }}
      />
    </View>
  );
}

export function RefreshIcon({ color, size = 18 }: IconProps) {
  const ring = Math.round(size * 0.78);
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <View
        style={{
          width: ring,
          height: ring,
          borderRadius: ring / 2,
          borderWidth: 1.75,
          borderColor: color,
          borderTopColor: 'transparent',
          transform: [{ rotate: '-40deg' }],
        }}
      />
      <View
        style={{
          width: 0,
          height: 0,
          borderLeftWidth: 3.5,
          borderRightWidth: 3.5,
          borderBottomWidth: 5,
          borderLeftColor: 'transparent',
          borderRightColor: 'transparent',
          borderBottomColor: color,
          position: 'absolute',
          top: 2,
          right: 1,
          transform: [{ rotate: '50deg' }],
        }}
      />
    </View>
  );
}

export function ChevronIcon({
  color,
  size = 16,
  direction = 'down',
}: IconProps & { direction?: 'down' | 'up' | 'right' | 'left' }) {
  const rotate =
    direction === 'up'
      ? '-135deg'
      : direction === 'right'
        ? '-45deg'
        : direction === 'left'
          ? '135deg'
          : '45deg';
  const arm = Math.round(size * 0.45);
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <View
        style={{
          width: arm,
          height: arm,
          borderRightWidth: 1.75,
          borderBottomWidth: 1.75,
          borderColor: color,
          transform: [
            { translateY: direction === 'down' ? -1.5 : direction === 'up' ? 1.5 : 0 },
            { rotate },
          ],
        }}
      />
    </View>
  );
}

export function CheckIcon({ color, size = 16 }: IconProps) {
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <View
        style={{
          width: Math.round(size * 0.62),
          height: Math.round(size * 0.34),
          borderLeftWidth: 2,
          borderBottomWidth: 2,
          borderColor: color,
          transform: [{ translateY: -1.5 }, { rotate: '-45deg' }],
        }}
      />
    </View>
  );
}

export function CloseIcon({ color, size = 16 }: IconProps) {
  const len = Math.round(size * 0.72);
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <View
        style={{
          position: 'absolute',
          width: len,
          height: 1.75,
          borderRadius: 1,
          backgroundColor: color,
          transform: [{ rotate: '45deg' }],
        }}
      />
      <View
        style={{
          position: 'absolute',
          width: len,
          height: 1.75,
          borderRadius: 1,
          backgroundColor: color,
          transform: [{ rotate: '-45deg' }],
        }}
      />
    </View>
  );
}

export function ClockIcon({ color, size = 14 }: IconProps) {
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <View
        style={{
          width: size - 2,
          height: size - 2,
          borderRadius: (size - 2) / 2,
          borderWidth: 1.5,
          borderColor: color,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            position: 'absolute',
            top: 2,
            width: 1.5,
            height: Math.round(size * 0.28),
            backgroundColor: color,
            borderRadius: 1,
          }}
        />
        <View
          style={{
            position: 'absolute',
            right: 2.5,
            width: Math.round(size * 0.24),
            height: 1.5,
            backgroundColor: color,
            borderRadius: 1,
          }}
        />
      </View>
    </View>
  );
}

export function BagIcon({ color, size = 14 }: IconProps) {
  const w = Math.round(size * 0.78);
  const h = Math.round(size * 0.64);
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <View
        style={{
          width: Math.round(w * 0.56),
          height: Math.round(h * 0.48),
          borderTopLeftRadius: 6,
          borderTopRightRadius: 6,
          borderWidth: 1.5,
          borderBottomWidth: 0,
          borderColor: color,
          marginBottom: -1,
        }}
      />
      <View
        style={{
          width: w,
          height: h,
          borderRadius: 2.5,
          borderWidth: 1.5,
          borderColor: color,
        }}
      />
    </View>
  );
}

export function TruckIcon({ color, size = 14 }: IconProps) {
  return (
    <View
      style={[
        styles.box,
        { width: size, height: size, flexDirection: 'row', alignItems: 'flex-end' },
      ]}
    >
      <View
        style={{
          width: Math.round(size * 0.58),
          height: Math.round(size * 0.52),
          borderWidth: 1.5,
          borderColor: color,
          borderRadius: 1.5,
          marginBottom: 2,
        }}
      />
      <View
        style={{
          width: Math.round(size * 0.32),
          height: Math.round(size * 0.38),
          borderWidth: 1.5,
          borderLeftWidth: 0,
          borderColor: color,
          borderTopRightRadius: 2,
          borderBottomRightRadius: 1.5,
          marginBottom: 2,
        }}
      />
      <View
        style={{
          position: 'absolute',
          bottom: 0.5,
          left: 2,
          width: 3.5,
          height: 3.5,
          borderRadius: 2,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          bottom: 0.5,
          right: 1.5,
          width: 3.5,
          height: 3.5,
          borderRadius: 2,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

export function QueueTabIcon({ color, size = 20 }: IconProps) {
  const barW = Math.round(size * 0.78);
  return (
    <View style={[styles.box, { width: size, height: size, gap: 3 }]}>
      <View style={{ width: barW, height: 2, borderRadius: 1, backgroundColor: color }} />
      <View style={{ width: barW, height: 2, borderRadius: 1, backgroundColor: color }} />
      <View
        style={{
          width: Math.round(barW * 0.65),
          height: 2,
          borderRadius: 1,
          backgroundColor: color,
          alignSelf: 'flex-start',
          marginLeft: Math.round((size - barW) / 2),
        }}
      />
    </View>
  );
}

export function HistoryTabIcon({ color, size = 20 }: IconProps) {
  return <ClockIcon color={color} size={size - 2} />;
}

export function StoreTabIcon({ color, size = 20 }: IconProps) {
  const w = Math.round(size * 0.78);
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <View
        style={{
          width: w + 2,
          height: Math.round(size * 0.24),
          borderTopLeftRadius: 3,
          borderTopRightRadius: 3,
          borderWidth: 1.6,
          borderColor: color,
          marginBottom: -1,
        }}
      />
      <View
        style={{
          width: w - 2,
          height: Math.round(size * 0.44),
          borderWidth: 1.6,
          borderTopWidth: 0,
          borderColor: color,
          borderBottomLeftRadius: 2,
          borderBottomRightRadius: 2,
          alignItems: 'center',
          justifyContent: 'flex-end',
        }}
      >
        <View
          style={{
            width: 5,
            height: 5,
            borderTopLeftRadius: 1,
            borderTopRightRadius: 1,
            borderWidth: 1.4,
            borderBottomWidth: 0,
            borderColor: color,
          }}
        />
      </View>
    </View>
  );
}

export function AlertIcon({ color, size = 16 }: IconProps) {
  return (
    <View
      style={[
        styles.box,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 1.6,
          borderColor: color,
        },
      ]}
    >
      <View
        style={{
          width: 1.8,
          height: Math.round(size * 0.34),
          backgroundColor: color,
          borderRadius: 1,
        }}
      />
      <View
        style={{ width: 2, height: 2, borderRadius: 1, backgroundColor: color, marginTop: 1.5 }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

import { StyleSheet, View } from 'react-native';

type IconProps = {
  color: string;
  size?: number;
};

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

export function ChevronIcon({
  color,
  size = 16,
  direction = 'left',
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
          transform: [{ rotate }],
        }}
      />
    </View>
  );
}

export function PlusIcon({ color, size = 14 }: IconProps) {
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <View
        style={{
          position: 'absolute',
          width: size - 4,
          height: 1.9,
          backgroundColor: color,
          borderRadius: 1,
        }}
      />
      <View
        style={{
          position: 'absolute',
          width: 1.9,
          height: size - 4,
          backgroundColor: color,
          borderRadius: 1,
        }}
      />
    </View>
  );
}

export function MinusIcon({ color, size = 14 }: IconProps) {
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <View style={{ width: size - 4, height: 1.9, backgroundColor: color, borderRadius: 1 }} />
    </View>
  );
}

export function CheckIcon({ color, size = 18 }: IconProps) {
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <View
        style={{
          width: Math.round(size * 0.62),
          height: Math.round(size * 0.34),
          borderLeftWidth: 2.2,
          borderBottomWidth: 2.2,
          borderColor: color,
          transform: [{ translateY: -1.5 }, { rotate: '-45deg' }],
        }}
      />
    </View>
  );
}

export function ShopTabIcon({ color, size = 20 }: IconProps) {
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

export function BagIcon({ color, size = 20 }: IconProps) {
  const w = Math.round(size * 0.74);
  const h = Math.round(size * 0.6);
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <View
        style={{
          width: Math.round(w * 0.54),
          height: Math.round(h * 0.46),
          borderTopLeftRadius: 6,
          borderTopRightRadius: 6,
          borderWidth: 1.6,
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
          borderWidth: 1.6,
          borderColor: color,
        }}
      />
    </View>
  );
}

export function ClockIcon({ color, size = 20 }: IconProps) {
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <View
        style={{
          width: size - 2,
          height: size - 2,
          borderRadius: (size - 2) / 2,
          borderWidth: 1.6,
          borderColor: color,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            position: 'absolute',
            top: 3,
            width: 1.6,
            height: Math.round(size * 0.25),
            backgroundColor: color,
            borderRadius: 1,
          }}
        />
        <View
          style={{
            position: 'absolute',
            right: 3.5,
            width: Math.round(size * 0.22),
            height: 1.6,
            backgroundColor: color,
            borderRadius: 1,
          }}
        />
      </View>
    </View>
  );
}

export function TruckIcon({ color, size = 18 }: IconProps) {
  return (
    <View
      style={[
        styles.box,
        { width: size, height: size, flexDirection: 'row', alignItems: 'flex-end' },
      ]}
    >
      <View
        style={{
          width: Math.round(size * 0.56),
          height: Math.round(size * 0.5),
          borderWidth: 1.6,
          borderColor: color,
          borderRadius: 1.5,
          marginBottom: 2,
        }}
      />
      <View
        style={{
          width: Math.round(size * 0.3),
          height: Math.round(size * 0.36),
          borderWidth: 1.6,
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
          left: 2.5,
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
          right: 2,
          width: 3.5,
          height: 3.5,
          borderRadius: 2,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

export function BellIcon({ color, size = 20 }: IconProps) {
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <View
        style={{
          width: Math.round(size * 0.62),
          height: Math.round(size * 0.58),
          borderTopLeftRadius: Math.round(size * 0.31),
          borderTopRightRadius: Math.round(size * 0.31),
          borderWidth: 1.6,
          borderBottomWidth: 0,
          borderColor: color,
          marginBottom: -1,
        }}
      />
      <View
        style={{
          width: Math.round(size * 0.78),
          height: 1.75,
          borderRadius: 1,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          width: 5,
          height: 3.5,
          borderBottomLeftRadius: 3,
          borderBottomRightRadius: 3,
          borderWidth: 1.5,
          borderTopWidth: 0,
          borderColor: color,
          marginTop: 0.5,
        }}
      />
    </View>
  );
}

export function RefreshIcon({ color, size = 18 }: IconProps) {
  const ring = Math.round(size * 0.74);
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <View
        style={{
          width: ring,
          height: ring,
          borderRadius: ring / 2,
          borderWidth: 1.75,
          borderColor: color,
          borderRightColor: 'transparent',
          transform: [{ rotate: '-25deg' }],
        }}
      />
      <View
        style={{
          position: 'absolute',
          top: 2,
          right: 2.5,
          width: 5,
          height: 5,
          borderTopWidth: 1.75,
          borderRightWidth: 1.75,
          borderColor: color,
          transform: [{ rotate: '45deg' }],
        }}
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

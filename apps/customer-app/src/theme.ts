import { Platform } from 'react-native';

export const colors = {
  canvas: '#F8F6F1',
  surface: '#FFFFFF',
  surfaceSunken: '#EFECE6',
  surfaceSubtle: '#FBF9F5',
  ink: '#161917',
  inkSecondary: '#464A45',
  inkMuted: '#63605A',
  border: '#E2DDD4',
  borderStrong: '#CCC5B9',
  primary: '#0F6A56',
  primaryPressed: '#0B5242',
  primarySoft: '#E6F2EE',
  terracotta: '#8C3B26',
  terracottaBg: '#FBF0EC',
  amberText: '#8A5300',
  amberBg: '#FDF4E3',
  blueText: '#1D4F91',
  blueBg: '#ECF3FC',
  greenText: '#1D6B3C',
  greenBg: '#EAF6EE',
  redText: '#A62C22',
  redBg: '#FDF0EE',
  white: '#FFFFFF',
} as const;

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radius = {
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
} as const;

export const displaySerif = Platform.select({
  ios: 'Georgia',
  android: 'serif',
  default: 'Georgia, serif',
});

export const tabular = {
  fontVariant: ['tabular-nums'] as 'tabular-nums'[],
};

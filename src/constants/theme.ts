import '@/global.css';

import { Platform } from 'react-native';

const background = '#F7F9FC';
const muted = '#64748B';

export const Colors = {
  light: {
    text: '#202D43',
    background,
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#EAF3FF',
    textSecondary: muted,
  },
  dark: {
    text: '#FFFFFF',
    background: '#121A25',
    backgroundElement: '#202D43',
    backgroundSelected: '#163D73',
    textSecondary: '#B3C1D3',
  },
  primary: '#1976D2',
  navy: '#163D73',
  brandText: '#123B70',
  background,
  paleBlue: '#EAF3FF',
  white: '#FFFFFF',
  ink: '#202D43',
  muted,
  border: '#DCE6F2',
  cyan: '#19B8D7',
  green: '#16A765',
  red: '#E3292E',
  shadow: '#15365B',
} as const;

export type ThemeColor = keyof typeof Colors.light;

export const Fonts = Platform.select({
  ios: { sans: 'system-ui', serif: 'ui-serif', rounded: 'ui-rounded', mono: 'ui-monospace' },
  default: { sans: 'normal', serif: 'serif', rounded: 'normal', mono: 'monospace' },
  web: { sans: 'var(--font-display)', serif: 'var(--font-serif)', rounded: 'var(--font-rounded)', mono: 'var(--font-mono)' },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 12,
  four: 16,
  five: 20,
  six: 24,
  seven: 32,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;

export const Radius = {
  small: 12,
  medium: 16,
  large: 22,
  extraLarge: 32,
} as const;

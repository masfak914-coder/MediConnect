const background = '#F7F9FC';
const muted = '#64748B';

export const Colors = {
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

export const Radius = {
  small: 12,
  medium: 16,
  large: 22,
  extraLarge: 32,
} as const;

import type { PropsWithChildren } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { Colors, Radius } from '@/constants/theme';

type Props = PropsWithChildren<{
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'quiet';
  disabled?: boolean;
  loading?: boolean;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
}>;

export function AppButton({
  children,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  compact,
  style,
  labelStyle,
}: Props) {
  const textColor = variant === 'primary' || variant === 'danger' ? Colors.white : Colors.navy;
  const unavailable = disabled || loading || !onPress;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={typeof children === 'string' ? children : undefined}
      accessibilityState={{ disabled: unavailable, busy: loading }}
      disabled={unavailable}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compact ? styles.compact : undefined,
        variant === 'primary' ? styles.primary : undefined,
        variant === 'secondary' ? styles.secondary : undefined,
        variant === 'danger' ? styles.danger : undefined,
        variant === 'quiet' ? styles.quiet : undefined,
        style,
        unavailable ? styles.disabled : undefined,
        pressed && !unavailable ? styles.pressed : undefined,
      ]}
    >
      {loading ? <ActivityIndicator color={textColor} /> : (
        <View style={styles.labelWrap}><Text style={[styles.label, { color: textColor }, labelStyle]}>{children}</Text></View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    paddingHorizontal: 18,
    borderRadius: Radius.small,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compact: { minHeight: 44, paddingHorizontal: 16 },
  primary: {
    backgroundColor: Colors.primary,
    shadowColor: Colors.shadow,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 3,
  },
  secondary: { backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border },
  danger: { backgroundColor: Colors.red },
  quiet: { backgroundColor: 'transparent' },
  disabled: { opacity: 0.55 },
  pressed: { opacity: 0.86, transform: [{ scale: 0.99 }] },
  labelWrap: { minHeight: 24, justifyContent: 'center' },
  label: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
});

import type { PropsWithChildren, ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/AppIcon';
import { ScreenContainer } from '@/components/ScreenContainer';
import { Colors, Spacing } from '@/constants/theme';

type Props = PropsWithChildren<{
  title: string;
  description: string;
  icon: string;
  tone?: 'info' | 'success' | 'danger';
  authRequired?: boolean;
  details?: ReactNode;
}>;

const tones = {
  info: { color: Colors.primary, backgroundColor: '#DFEBF8' },
  success: { color: Colors.green, backgroundColor: '#DDF1E8' },
  danger: { color: Colors.red, backgroundColor: '#F8E7E8' },
};

export function ConfirmationScreen({ title, description, icon, tone = 'info', authRequired = true, details, children }: Props) {
  const { color, backgroundColor } = tones[tone];
  return (
    <ScreenContainer authRequired={authRequired} contentStyle={styles.screen}>
      <View style={styles.brandHeader}>
        <Text style={styles.brand}>MediConnect</Text>
      </View>
      <View style={styles.body}>
        <View style={[styles.circle, { backgroundColor }]}>
          <AppIcon name={icon} color={color} size={36} />
        </View>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        <Text style={styles.description}>{description}</Text>
        {details}
      </View>
      <View style={styles.actions}>{children}</View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  screen: { paddingTop: 0, paddingBottom: 64, gap: 0 },
  brandHeader: { minHeight: 112, marginHorizontal: -Spacing.six, padding: Spacing.six, backgroundColor: Colors.paleBlue },
  brand: { color: Colors.navy, fontSize: 18, fontWeight: '700' },
  body: { flexGrow: 1, paddingTop: Spacing.seven, paddingBottom: Spacing.six, gap: Spacing.four },
  circle: { width: 104, height: 104, borderRadius: 52, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: Spacing.five },
  title: { color: Colors.navy, fontSize: 27, fontWeight: '700', letterSpacing: -0.5 },
  description: { color: Colors.muted, fontSize: 14, lineHeight: 21 },
  actions: { gap: Spacing.four },
});

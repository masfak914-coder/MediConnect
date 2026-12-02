import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { BrandMark } from '@/components/BrandMark';
import { ScreenContainer } from '@/components/ScreenContainer';
import { Colors, Spacing } from '@/constants/theme';

export default function WelcomeScreen() {
  return (
    <ScreenContainer authRequired={false} contentStyle={styles.content}>
      <View style={styles.brand}>
        <BrandMark />
        <View style={styles.wordmark}>
          <Text accessibilityRole="header" style={styles.title}>MediConnect</Text>
          <Text style={styles.tagline}>Your health, connected.</Text>
        </View>
      </View>
      <AppButton onPress={() => router.push('/login')} style={styles.button} labelStyle={styles.buttonLabel}>
        Get Started
      </AppButton>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: Spacing.six,
    paddingTop: 0,
    paddingBottom: 78,
    gap: 0,
  },
  brand: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: Spacing.seven + Spacing.three + Spacing.half,
    paddingBottom: Spacing.seven,
    gap: Spacing.seven,
  },
  wordmark: { gap: Spacing.two },
  title: { color: Colors.brandText, fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.3, textAlign: 'center' },
  tagline: { color: Colors.muted, fontSize: 14, lineHeight: 22, letterSpacing: 0.15, textAlign: 'center' },
  button: { minHeight: 56, paddingVertical: Spacing.three },
  buttonLabel: { fontSize: 16, fontWeight: '600' },
});

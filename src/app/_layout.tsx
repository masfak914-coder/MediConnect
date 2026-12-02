import { Stack } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AppButton } from '@/components/AppButton';
import { InAppPopupProvider } from '@/components/InAppPopups';
import { ScreenContainer } from '@/components/ScreenContainer';
import { Colors, Spacing } from '@/constants/theme';
import { AppProvider, useApp } from '@/contexts/AppContext';
import { authErrorMessage } from '@/services/auth';

export default function RootLayout() {
  return (
    <GestureHandlerRootView>
      <InAppPopupProvider>
        <AppProvider>
          <AppNavigator />
        </AppProvider>
      </InAppPopupProvider>
    </GestureHandlerRootView>
  );
}

function AppNavigator() {
  const { loading, pendingProfile, profileError, user } = useApp();

  if (loading) {
    return (
      <ScreenContainer authRequired={false} scroll={false} contentStyle={styles.loading}>
        <ActivityIndicator size="large" color={Colors.primary} />
        <Text accessibilityLiveRegion="polite" style={styles.message}>Loading your patient session…</Text>
      </ScreenContainer>
    );
  }

  if (profileError) return <ProfileLoadError message={profileError} />;

  return (
    <Stack screenOptions={{ headerShown: false, statusBarStyle: 'dark', contentStyle: { backgroundColor: Colors.background } }}>
      <Stack.Protected guard={!user && !pendingProfile} redirectTo={pendingProfile ? '/complete-profile' : '/(tabs)/(home)'}>
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="index" options={{ statusBarHidden: true }} />
        <Stack.Screen name="reset-password" />
      </Stack.Protected>
      <Stack.Protected guard={Boolean(pendingProfile)} redirectTo={user ? '/(tabs)/(home)' : '/login'}>
        <Stack.Screen name="complete-profile" />
      </Stack.Protected>
      <Stack.Protected guard={Boolean(user)} redirectTo={pendingProfile ? '/complete-profile' : '/login'}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="booking/confirmed" />
        <Stack.Screen name="booking/cancel/[id]" />
        <Stack.Screen name="support/confirmed" />
      </Stack.Protected>
    </Stack>
  );
}

function ProfileLoadError({ message }: { message: string }) {
  const { retryProfile, signOut } = useApp();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function logOut() {
    setBusy(true);
    setError('');
    try {
      await signOut();
    } catch (reason) {
      setError(authErrorMessage(reason, 'Unable to log out. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenContainer title="Patient profile unavailable" subtitle={message} authRequired={false}>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      <AppButton onPress={retryProfile} disabled={busy}>Try Again</AppButton>
      <AppButton variant="secondary" onPress={() => void logOut()} loading={busy}>Log Out</AppButton>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  loading: { alignItems: 'center', justifyContent: 'center', gap: Spacing.three },
  message: { color: Colors.muted, textAlign: 'center' },
  error: { color: Colors.red },
});

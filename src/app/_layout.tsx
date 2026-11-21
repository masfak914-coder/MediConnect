import { Stack } from 'expo-router';

import { AppProvider } from '@/contexts/AppContext';

export default function RootLayout() {
  return (
    <AppProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#F5F8FC' } }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="doctor/[id]" />
        <Stack.Screen name="hospital/[id]" />
        <Stack.Screen name="booking/new" />
        <Stack.Screen name="booking/confirmed" />
        <Stack.Screen name="booking/cancel/[id]" />
        <Stack.Screen name="services" />
        <Stack.Screen name="medical-history" />
        <Stack.Screen name="wellness" />
        <Stack.Screen name="support" />
        <Stack.Screen name="support/confirmed" />
        <Stack.Screen name="profile/edit" />
        <Stack.Screen name="reset-password" />
      </Stack>
    </AppProvider>
  );
}

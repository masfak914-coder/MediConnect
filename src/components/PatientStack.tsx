import { Stack } from 'expo-router';

import { Colors } from '@/constants/theme';

export function PatientStack() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Colors.background }, statusBarStyle: 'dark' }} />;
}

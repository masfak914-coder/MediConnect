import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/AppIcon';
import { Colors } from '@/constants/theme';

export const unstable_settings = { anchor: '(home)' };

export default function TabsLayout() {
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Colors.primary,
        tabBarInactiveTintColor: Colors.muted,
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          height: 66 + bottom,
          paddingTop: 7,
          paddingBottom: 8 + bottom,
          backgroundColor: Colors.white,
          borderTopColor: Colors.border,
          width: '100%',
          maxWidth: 480,
          alignSelf: 'center',
        },
        tabBarLabelStyle: { fontSize: 11 },
      }}
    >
      <Tabs.Screen name="(home)" options={{ title: 'Home', tabBarIcon: ({ color }) => <AppIcon name="home" color={String(color)} size={20} /> }} />
      <Tabs.Screen name="(doctors)" options={{ title: 'Doctors', tabBarIcon: ({ color }) => <AppIcon name="doctors" color={String(color)} size={20} /> }} />
      <Tabs.Screen name="(bookings)" options={{ title: 'Bookings', tabBarIcon: ({ color }) => <AppIcon name="calendar" color={String(color)} size={20} /> }} />
      <Tabs.Screen name="alerts" options={{ title: 'Alerts', tabBarIcon: ({ color }) => <AppIcon name="bell" color={String(color)} size={20} /> }} />
      <Tabs.Screen name="(profile)" options={{ title: 'Profile', tabBarIcon: ({ color }) => <AppIcon name="profile" color={String(color)} size={20} /> }} />
    </Tabs>
  );
}

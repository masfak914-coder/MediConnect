import { router, useSegments } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type PropsWithChildren } from 'react';
import { AccessibilityInfo, Animated, AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/AppIcon';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { firebaseAuth } from '@/firebase/config';

type Popup = { id: string; title: string; message: string };

const healthReminder: Popup = {
  id: 'health-reminder',
  title: 'MediConnect – Health Reminder',
  message: 'Stay hydrated! Remember to drink enough water.',
};
const popupDurationMs = 4_000;
const isAppActive = () => AppState.currentState === 'active';
const isServerActive = () => false;

const PopupContext = createContext<{
  showBookingPopup: (popup: Popup, patientId?: string) => void;
  showHealthReminder: () => void;
  hideHealthReminder: () => void;
  clearPopups: () => void;
  alertsOpenedFromPopup: boolean;
  clearPopupAlertsOrigin: () => void;
} | null>(null);

export function InAppPopupProvider({ children }: PropsWithChildren) {
  const segments = useSegments();
  const [queue, setQueue] = useState<Popup[]>([]);
  const [alertsOpenedFromPopup, setAlertsOpenedFromPopup] = useState(false);
  const shownBookings = useRef(new Set<string>());
  const pressedPopup = useRef<Popup | undefined>(undefined);

  const subscribeToAppState = useCallback((onChange: () => void) => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') setQueue([]);
      onChange();
    });
    return () => subscription.remove();
  }, []);
  const active = useSyncExternalStore(subscribeToAppState, isAppActive, isServerActive);
  const visible = active ? queue[0] : undefined;

  const actions = useMemo(() => ({
    showBookingPopup(popup: Popup, patientId?: string) {
      if (!patientId || firebaseAuth?.currentUser?.uid !== patientId || shownBookings.current.has(popup.id)) return;
      shownBookings.current.add(popup.id);
      // A saved booking takes priority over whichever popup is currently showing.
      setQueue((current) => [popup, ...current.slice(1)]);
    },
    showHealthReminder() {
      if (!isAppActive()) return;
      setQueue((current) => current.includes(healthReminder) ? current : [...current, healthReminder]);
    },
    hideHealthReminder() {
      setQueue((current) => current.filter((popup) => popup !== healthReminder));
    },
    clearPopups() {
      shownBookings.current.clear();
      setQueue([]);
      setAlertsOpenedFromPopup(false);
    },
    clearPopupAlertsOrigin() {
      setAlertsOpenedFromPopup(false);
    },
  }), []);
  const value = useMemo(() => ({ ...actions, alertsOpenedFromPopup }), [actions, alertsOpenedFromPopup]);

  useEffect(() => {
    pressedPopup.current = undefined;
    if (!visible) return;
    const timer = setTimeout(() => {
      setQueue((current) => current[0] === visible ? current.slice(1) : current);
    }, popupDurationMs);
    return () => clearTimeout(timer);
  }, [visible]);

  function openAlerts() {
    if (!visible || pressedPopup.current === visible) return;
    pressedPopup.current = visible;
    setQueue((current) => current[0] === visible ? current.slice(1) : current);
    const withinTabs = segments[0] === '(tabs)';
    if (withinTabs && segments[1] === 'alerts') return;
    setAlertsOpenedFromPopup(true);
    if (withinTabs) router.navigate('/alerts');
    else router.dismissTo('/alerts');
  }

  return (
    <PopupContext.Provider value={value}>
      {children}
      {visible ? <InAppPopup key={visible.id} popup={visible} onPress={openAlerts} /> : null}
    </PopupContext.Provider>
  );
}

export function useInAppPopups() {
  const context = useContext(PopupContext);
  if (!context) throw new Error('useInAppPopups must be used within InAppPopupProvider.');
  return context;
}

function InAppPopup({ popup, onPress }: { popup: Popup; onPress: () => void }) {
  const { top } = useSafeAreaInsets();
  const [opacity] = useState(() => new Animated.Value(0));
  const announcement = `${popup.title}. ${popup.message}`;

  useEffect(() => {
    const fade = Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: Platform.OS !== 'web' });
    fade.start();
    AccessibilityInfo.announceForAccessibility(announcement);
    return () => fade.stop();
  }, [announcement, opacity]);

  return (
    <Animated.View pointerEvents="box-none" style={[styles.position, { top: top + Spacing.two, opacity }]}>
      <Pressable style={styles.popup} accessibilityRole="button" accessibilityLabel={announcement}
        accessibilityHint="Opens Alerts" onPress={onPress}>
        <AppIcon name={popup === healthReminder ? 'bell' : 'check'} color={Colors.white} size={21} />
        <View style={styles.copy}>
          <Text style={styles.title} numberOfLines={2}>{popup.title}</Text>
          <Text style={styles.message} numberOfLines={3}>{popup.message}</Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  position: { position: 'absolute', left: Spacing.four, right: Spacing.four, alignItems: 'center', zIndex: 10 },
  popup: {
    width: '100%', maxWidth: 440, flexDirection: 'row', alignItems: 'center', gap: Spacing.three,
    padding: Spacing.four, borderRadius: Radius.medium, backgroundColor: Colors.primary,
    boxShadow: '0 4px 12px rgba(21, 54, 91, 0.18)', elevation: 4,
  },
  copy: { flex: 1, minWidth: 0, gap: Spacing.half },
  title: { color: Colors.white, fontSize: 15, fontWeight: '700' },
  message: { color: Colors.white, fontSize: 14, lineHeight: 20 },
});

import { useRef, useState, type PropsWithChildren } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';

import { AppButton } from '@/components/AppButton';
import { AppIcon } from '@/components/AppIcon';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { describeFirestoreReadError } from '@/services/firestoreRead';

type Props = PropsWithChildren<{
  label: string;
  title: string;
  message: string;
  onRemove: () => Promise<void>;
}>;

export function SwipeRemove({ children, label, title, message, onRemove }: Props) {
  const swipeable = useRef<SwipeableMethods>(null);
  const saving = useRef(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [error, setError] = useState('');

  function askToRemove() {
    swipeable.current?.close();
    setError('');
    setConfirming(true);
  }

  function keepItem() {
    if (!saving.current) setConfirming(false);
  }

  async function removeItem() {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      await onRemove();
      setRemoved(true);
    } catch (reason) {
      const { code, feedback } = describeFirestoreReadError(reason);
      switch (code) {
        case 'permission-denied':
          setError('Firestore denied this removal. Check that you’re signed in to the correct account.');
          break;
        case 'unauthenticated':
          setError('Sign in again to remove this item.');
          break;
        case 'unavailable':
        case 'deadline-exceeded':
        case 'not-configured':
          setError(feedback);
          break;
        default:
          setError('Couldn’t remove this item. Please try again.');
      }
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  if (removed) return null;

  return (
    <View>
      {Platform.OS === 'web' ? (
        <>
          {children}
          <Pressable accessibilityRole="button" onPress={askToRemove} style={styles.fallback}>
            <AppIcon name="trash" color={Colors.red} size={16} />
            <Text style={styles.fallbackText}>{label}</Text>
          </Pressable>
        </>
      ) : (
        <ReanimatedSwipeable ref={swipeable} friction={2} leftThreshold={40} overshootLeft={false}
          containerStyle={styles.swipeable}
          renderLeftActions={() => (
            <Pressable accessibilityRole="button" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
              onPress={askToRemove} style={styles.swipeAction}>
              <AppIcon name="trash" color={Colors.white} size={20} />
              <Text style={styles.swipeLabel}>{label}</Text>
            </Pressable>
          )}>
          <View accessible accessibilityActions={[{ name: 'remove', label }]} onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === 'remove') askToRemove();
          }}>
            {children}
          </View>
        </ReanimatedSwipeable>
      )}
      <Modal animationType="fade" transparent visible={confirming} onRequestClose={keepItem}>
        <View style={styles.backdrop}>
          <View accessibilityViewIsModal style={styles.dialog}>
            <Text accessibilityRole="header" style={styles.title}>{title}</Text>
            <Text style={styles.message}>{message}</Text>
            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            <AppButton variant="danger" loading={busy} onPress={() => void removeItem()}>{label}</AppButton>
            <AppButton variant="secondary" disabled={busy} onPress={keepItem}>Cancel</AppButton>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  swipeable: { borderRadius: Radius.medium },
  swipeAction: {
    width: 112, alignItems: 'center', justifyContent: 'center', gap: Spacing.one,
    padding: Spacing.two, backgroundColor: Colors.red,
  },
  swipeLabel: { color: Colors.white, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  fallback: { alignSelf: 'flex-end', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Spacing.one, paddingHorizontal: Spacing.two },
  fallbackText: { color: Colors.red, fontSize: 13, fontWeight: '700' },
  backdrop: { flex: 1, padding: Spacing.six, alignItems: 'center', justifyContent: 'center', backgroundColor: '#00000066' },
  dialog: { width: '100%', maxWidth: 420, gap: Spacing.three, padding: Spacing.four, borderRadius: Radius.medium, backgroundColor: Colors.white },
  title: { color: Colors.ink, fontSize: 16, fontWeight: '700' },
  message: { color: Colors.muted, fontSize: 14, lineHeight: 20 },
  error: { color: Colors.red, fontSize: 14 },
});

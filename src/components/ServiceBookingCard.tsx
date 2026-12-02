import { useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { AppIcon } from '@/components/AppIcon';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { formatServiceBookingDate } from '@/data/serviceBookingSchedule';
import { describeFirestoreReadError } from '@/services/firestoreRead';
import type { ServiceBooking } from '@/types/models';

type Props = {
  booking: ServiceBooking;
  canManage: boolean;
  onCancel: () => Promise<void>;
  onReschedule: () => void;
};

export function ServiceBookingCard({ booking, canManage, onCancel, onReschedule }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function confirmCancellation() {
    setBusy(true);
    setError('');
    try {
      await onCancel();
      setConfirming(false);
    } catch (reason) {
      setError(describeFirestoreReadError(reason).feedback);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.card}>
      <View style={styles.heading}>
        <View style={styles.icon}><AppIcon name={booking.serviceCategory === 'Lab test' ? 'lab' : 'packages'} color={Colors.cyan} size={22} /></View>
        <View style={styles.copy}>
          <Text style={styles.title}>{booking.serviceName}</Text>
          <Text style={styles.meta}>{booking.serviceCategory}</Text>
        </View>
      </View>
      <Text style={[styles.status, booking.status === 'Cancelled' ? styles.cancelled : undefined]}>
        {booking.status === 'Requested' ? 'Requested · facility confirmation pending' : 'Cancelled'}
      </Text>
      <Text style={styles.meta}>{formatServiceBookingDate(booking.date)} · {booking.timezone}</Text>
      <Text style={styles.meta}>
        {booking.session ? `${booking.session} · ${booking.time}` : `Previous time · ${booking.time}`}
      </Text>
      <Text style={styles.meta}>LKR {booking.price.toLocaleString()}</Text>
      {canManage && booking.status === 'Requested' ? (
        <View style={styles.actions}>
          <View style={styles.action}>
            <AppButton compact variant="secondary" onPress={onReschedule}>Reschedule</AppButton>
          </View>
          <View style={styles.action}>
            <AppButton compact variant="secondary" onPress={() => { setError(''); setConfirming(true); }}>Cancel</AppButton>
          </View>
        </View>
      ) : null}
      <Modal animationType="fade" transparent visible={confirming} onRequestClose={() => { if (!busy) setConfirming(false); }}>
        <View style={styles.modalBackdrop}>
          <View accessibilityRole="alert" style={styles.dialog}>
            <Text style={styles.title}>Cancel this booking request?</Text>
            <Text style={styles.meta}>This will update the request in your account. The facility has not confirmed the visit.</Text>
            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            <AppButton variant="danger" loading={busy} onPress={() => void confirmCancellation()}>Confirm cancellation</AppButton>
            <AppButton variant="secondary" disabled={busy} onPress={() => setConfirming(false)}>Keep request</AppButton>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.two, padding: Spacing.four, borderRadius: Radius.medium, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  heading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  icon: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.paleBlue },
  copy: { flex: 1, gap: 3 },
  title: { color: Colors.ink, fontSize: 16, fontWeight: '700' },
  status: { color: Colors.primary, fontSize: 13, fontWeight: '700' },
  cancelled: { color: Colors.red },
  meta: { color: Colors.muted, fontSize: 14, lineHeight: 20 },
  actions: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.one },
  action: { flex: 1 },
  modalBackdrop: { flex: 1, padding: Spacing.six, alignItems: 'center', justifyContent: 'center', backgroundColor: '#00000066' },
  dialog: { width: '100%', maxWidth: 420, gap: Spacing.three, padding: Spacing.four, borderRadius: Radius.medium, backgroundColor: Colors.white },
  error: { color: Colors.red, fontSize: 14 },
});

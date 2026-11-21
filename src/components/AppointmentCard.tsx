import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { Colors, Radius, Spacing } from '@/constants/theme';
import type { Appointment } from '@/types/models';

type Props = {
  appointment: Appointment;
  onReschedule?: () => void;
  onCancel?: () => void;
};

export function AppointmentCard({ appointment, onReschedule, onCancel }: Props) {
  const statusColor = appointment.status === 'Confirmed'
    ? Colors.green
    : appointment.status === 'Cancelled' ? Colors.red : Colors.muted;
  return (
    <View style={styles.card}>
      <Text style={[styles.status, { color: statusColor }]}>{appointment.status}</Text>
      <Text style={styles.doctor}>{appointment.doctorName}</Text>
      <Text style={styles.meta}>{appointment.specialty} · {appointment.hospital}</Text>
      <View style={styles.divider} />
      <Text style={styles.date}>{formatDate(appointment.date)}</Text>
      <Text style={styles.meta}>{appointment.time} · {appointment.consultationType} consultation</Text>
      {appointment.status === 'Confirmed' && (onReschedule || onCancel) ? (
        <View style={styles.actions}>
          {onReschedule ? <View style={styles.action}><AppButton compact onPress={onReschedule}>Reschedule</AppButton></View> : null}
          {onCancel ? <View style={styles.action}><AppButton compact variant="secondary" onPress={onCancel}>Cancel</AppButton></View> : null}
        </View>
      ) : null}
    </View>
  );
}

export function formatDate(date: string) {
  return new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two,
    padding: Spacing.four,
    borderRadius: Radius.medium,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white,
    shadowColor: Colors.shadow,
    shadowOpacity: 0.04,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  status: { fontSize: 13, fontWeight: '700' },
  doctor: { color: Colors.navy, fontSize: 18, fontWeight: '700' },
  meta: { color: Colors.muted, fontSize: 14, lineHeight: 20 },
  divider: { height: 1, backgroundColor: Colors.border, marginVertical: 3 },
  date: { color: Colors.ink, fontSize: 16, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: Spacing.three, marginTop: 4 },
  action: { flex: 1 },
});

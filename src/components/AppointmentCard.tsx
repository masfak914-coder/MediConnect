import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { AppIcon } from '@/components/AppIcon';
import { DoctorAvatar } from '@/components/DoctorAvatar';
import { Colors, Radius, Spacing } from '@/constants/theme';
import type { Appointment, Doctor } from '@/types/models';

type Props = {
  appointment: Appointment;
  onReschedule?: () => void;
  onCancel?: () => void;
  compact?: boolean;
  showDetails?: boolean;
  doctor?: Doctor;
};

export function AppointmentCard({ appointment, onReschedule, onCancel, compact, showDetails, doctor: provider }: Props) {
  const statusColor = appointment.status === 'Confirmed'
    ? Colors.green
    : appointment.status === 'Cancelled' ? Colors.red : Colors.muted;
  if (compact) return (
    <View style={[styles.card, styles.compact]}>
      {provider ? <DoctorAvatar doctor={provider} style={styles.avatar} /> : (
        <View style={styles.avatarFallback}><AppIcon name={appointment.serviceId ? 'lab' : 'calendar-check'} size={23} /></View>
      )}
      <View style={styles.compactCopy}>
        <Text style={styles.compactTitle}>{appointment.doctorName}</Text>
        <Text style={styles.meta}>
          {appointment.status === 'Confirmed' ? appointment.specialty : appointment.status} · {formatDate(appointment.date)}
        </Text>
        {showDetails ? <Text style={styles.meta}>{[appointment.hospital, appointment.time, appointment.consultationType, `LKR ${appointment.fee.toLocaleString()}`].filter(Boolean).join(' · ')}</Text> : null}
      </View>
    </View>
  );
  return (
    <View style={styles.card}>
      <Text style={[styles.status, { color: statusColor }]}>{appointment.status}</Text>
      <Text style={styles.doctor}>{appointment.doctorName}</Text>
      <Text style={styles.meta}>{appointment.specialty} · {appointment.hospital}</Text>
      <View style={styles.divider} />
      <Text style={styles.date}>{formatDate(appointment.date)}</Text>
      <Text style={styles.meta}>{appointment.time} · {appointment.consultationType} consultation</Text>
      <Text style={styles.meta}>LKR {appointment.fee.toLocaleString()}</Text>
      {appointment.status === 'Confirmed' && (onReschedule || onCancel) ? (
        <View style={styles.actions}>
          {onReschedule ? <View style={styles.action}><AppButton compact onPress={onReschedule}>Reschedule</AppButton></View> : null}
          {onCancel ? <View style={styles.action}><AppButton compact variant="secondary" style={styles.cancel} labelStyle={styles.cancelLabel} onPress={onCancel}>Cancel</AppButton></View> : null}
        </View>
      ) : null}
    </View>
  );
}

export function formatDate(date: string) {
  const day = new Date(`${date}T12:00:00`);
  if (!Number.isFinite(day.getTime())) return 'Date unavailable';
  return day.toLocaleDateString('en-GB', {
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
  cancel: { borderColor: Colors.red },
  cancelLabel: { color: Colors.red },
  compact: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 90, padding: Spacing.three },
  avatar: { width: 56, height: 56, borderRadius: Radius.medium },
  avatarFallback: { width: 56, height: 56, borderRadius: Radius.medium, backgroundColor: Colors.paleBlue, alignItems: 'center', justifyContent: 'center' },
  compactCopy: { flex: 1, minWidth: 0, gap: Spacing.one },
  compactTitle: { color: Colors.ink, fontSize: 16, fontWeight: '700' },
});

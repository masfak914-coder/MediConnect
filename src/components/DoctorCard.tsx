import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DoctorAvatar } from '@/components/DoctorAvatar';
import { Colors, Radius, Spacing } from '@/constants/theme';
import type { Doctor } from '@/types/models';

export function DoctorCard({ doctor, onPress }: { doctor: Doctor; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityHint="Opens doctor details" onPress={onPress} style={({ pressed }) => [styles.card, pressed ? styles.pressed : undefined]}>
      <DoctorAvatar doctor={doctor} style={styles.avatar} />
      <View style={styles.copy}>
        <Text style={styles.name}>{doctor.name}</Text>
        <Text style={styles.detail}>{doctor.specialty} · LKR {doctor.fee.toLocaleString()}</Text>
        {doctor.hospital ? <Text style={styles.hospital}>{doctor.hospital}</Text> : null}
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 90,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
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
  avatar: { width: 56, height: 56, borderRadius: 18, backgroundColor: Colors.paleBlue },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  name: { color: Colors.ink, fontSize: 16, fontWeight: '700' },
  detail: { color: Colors.muted, fontSize: 13 },
  hospital: { color: Colors.muted, fontSize: 12 },
  chevron: { color: Colors.navy, fontSize: 24, marginRight: 2 },
  pressed: { opacity: 0.85 },
});

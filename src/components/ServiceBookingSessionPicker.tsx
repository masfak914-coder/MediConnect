import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Radius, Spacing } from '@/constants/theme';
import type { ServiceBookingSession } from '@/types/models';

export type ServiceBookingSessionOption = {
  session: ServiceBookingSession;
  time: string;
};

type Props = {
  options: ServiceBookingSessionOption[];
  selectedSession?: ServiceBookingSession;
  disabled?: boolean;
  onSelect: (session: ServiceBookingSession) => void;
};

export function ServiceBookingSessionPicker({ options, selectedSession, disabled, onSelect }: Props) {
  return (
    <View style={styles.options}>
      {options.map(({ session, time }) => {
        const selected = selectedSession === session;
        return (
          <Pressable
            key={session}
            accessibilityRole="button"
            accessibilityLabel={`${session}, ${time}`}
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => onSelect(session)}
            style={[styles.option, selected ? styles.optionSelected : undefined, disabled ? styles.optionDisabled : undefined]}
          >
            <Text style={[styles.session, selected ? styles.selectedText : undefined]}>{session}</Text>
            <Text style={[styles.time, selected ? styles.selectedText : undefined]}>Time: {time}</Text>
            <Text style={[styles.hint, selected ? styles.selectedText : undefined]}>
              {selected ? 'Selected' : 'Suggested time'}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  options: { flexDirection: 'row', gap: Spacing.three },
  option: {
    flex: 1,
    minHeight: 112,
    justifyContent: 'center',
    gap: Spacing.one,
    padding: Spacing.three,
    borderRadius: Radius.medium,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white,
  },
  optionSelected: { borderColor: Colors.primary, backgroundColor: Colors.primary },
  optionDisabled: { opacity: 0.55 },
  session: { color: Colors.navy, fontSize: 16, fontWeight: '700' },
  time: { color: Colors.ink, fontSize: 14, fontWeight: '600' },
  hint: { color: Colors.muted, fontSize: 12 },
  selectedText: { color: Colors.white },
});

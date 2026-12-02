import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Spacing } from '@/constants/theme';

type Props = { title: string; action?: { label: string; onPress: () => void } };

export function SectionHeading({ title, action }: Props) {
  return (
    <View style={styles.row}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {action ? (
        <Pressable accessibilityRole="button" onPress={action.onPress} style={styles.target}>
          <Text style={styles.action}>{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two, marginTop: 4 },
  title: { color: Colors.navy, fontSize: 18, fontWeight: '700', flexShrink: 1 },
  target: { minHeight: 44, justifyContent: 'center' },
  action: { color: Colors.primary, fontSize: 13, fontWeight: '700' },
});

import { StyleSheet, Text, View } from 'react-native';

import { Colors } from '@/constants/theme';

export function SectionHeading({ title, action }: { title: string; action?: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.title}>{title}</Text>
      {action ? <Text style={styles.action}>{action}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  title: { color: Colors.navy, fontSize: 18, fontWeight: '700' },
  action: { color: Colors.primary, fontSize: 13, fontWeight: '700' },
});

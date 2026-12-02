import { useState } from 'react';
import type { KeyboardTypeOptions, TextInputProps } from 'react-native';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Colors, Radius, Spacing } from '@/constants/theme';

type Props = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  error?: string;
  multiline?: boolean;
  editable?: boolean;
  autoComplete?: TextInputProps['autoComplete'];
};

export function AppInput({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
  keyboardType,
  autoCapitalize,
  error,
  multiline,
  editable = true,
  autoComplete,
}: Props) {
  const [visible, setVisible] = useState(false);
  return (
    <View style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.inputWrap, multiline ? styles.multiline : undefined, error ? styles.invalid : undefined]}>
        <TextInput
          accessibilityLabel={label}
          style={[styles.input, multiline ? styles.multilineInput : undefined]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={Colors.muted}
          secureTextEntry={secureTextEntry && !visible}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoComplete={autoComplete}
          underlineColorAndroid="transparent"
          multiline={multiline}
          editable={editable}
          textAlignVertical={multiline ? 'top' : 'center'}
        />
        {secureTextEntry ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`} onPress={() => setVisible((current) => !current)} style={styles.show}>
            <Text style={styles.showLabel}>{visible ? 'Hide' : 'Show'}</Text>
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.two },
  label: { color: Colors.ink, fontSize: 13, fontWeight: '600' },
  inputWrap: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    borderRadius: Radius.small,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white,
  },
  input: { flex: 1, minWidth: 0, minHeight: 48, paddingVertical: 8, color: Colors.ink, fontSize: 15 },
  multiline: { minHeight: 120, alignItems: 'flex-start', paddingTop: 8 },
  multilineInput: { minHeight: 96 },
  invalid: { borderColor: Colors.red },
  error: { color: Colors.red, fontSize: 12 },
  show: { minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center', paddingLeft: 8 },
  showLabel: { color: Colors.primary, fontSize: 12, fontWeight: '700' },
});

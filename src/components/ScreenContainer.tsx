import type { PropsWithChildren, ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect } from 'expo-router';

import { Colors, Spacing } from '@/constants/theme';
import { useApp } from '@/contexts/AppContext';

type Props = PropsWithChildren<{
  title?: string;
  subtitle?: string;
  scroll?: boolean;
  footer?: ReactNode;
  authRequired?: boolean;
}>;

export function ScreenContainer({ children, title, subtitle, scroll = true, footer, authRequired = true }: Props) {
  const { user, loading } = useApp();
  if (authRequired && loading) {
    return (
      <SafeAreaView style={styles.loading} edges={['top', 'left', 'right']}>
        <ActivityIndicator color={Colors.primary} />
      </SafeAreaView>
    );
  }
  if (authRequired && !user) return <Redirect href="/login" />;
  const content = (
    <>
      {title ? <View style={styles.heading}>
        <TextTitle>{title}</TextTitle>
        {subtitle ? <TextSubtitle>{subtitle}</TextSubtitle> : null}
      </View> : null}
      {children}
    </>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.keyboard}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {scroll ? (
          <ScrollView
            contentContainerStyle={[styles.content, footer ? styles.withFooter : undefined]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {content}
          </ScrollView>
        ) : <View style={styles.content}>{content}</View>}
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function TextTitle({ children }: PropsWithChildren) {
  return <Text style={styles.title}>{children}</Text>;
}

function TextSubtitle({ children }: PropsWithChildren) {
  return <Text style={styles.subtitle}>{children}</Text>;
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.background },
  keyboard: { flex: 1 },
  content: {
    flexGrow: 1,
    paddingHorizontal: Spacing.five,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.six,
    gap: Spacing.four,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  heading: { gap: Spacing.one, marginBottom: Spacing.two },
  title: { color: Colors.navy, fontSize: 27, fontWeight: '700', letterSpacing: -0.5 },
  subtitle: { color: Colors.muted, fontSize: 15, lineHeight: 21 },
  withFooter: { paddingBottom: Spacing.two },
  footer: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: Spacing.five, paddingTop: Spacing.two, paddingBottom: Spacing.four },
});

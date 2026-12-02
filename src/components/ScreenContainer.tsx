import type { PropsWithChildren, ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, router, useSegments, type Href } from 'expo-router';

import { Colors, Spacing } from '@/constants/theme';
import { AppIcon } from '@/components/AppIcon';
import { useApp } from '@/contexts/AppContext';

type Props = PropsWithChildren<{
  title?: string;
  subtitle?: string;
  scroll?: boolean;
  footer?: ReactNode;
  authRequired?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  backTo?: Href;
}>;

export function ScreenContainer({
  children,
  title,
  subtitle,
  scroll = true,
  footer,
  authRequired = true,
  contentStyle,
  backTo,
}: Props) {
  const { user, loading } = useApp();
  const segments = useSegments();
  const withinTabs = segments[0] === '(tabs)';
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
        {backTo ? (
          <View style={styles.detailHeading}>
            <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.canGoBack() ? router.back() : router.replace(backTo)} style={styles.back}>
              <AppIcon name="back" color={Colors.navy} size={19} />
            </Pressable>
            <Text accessibilityRole="header" style={styles.detailTitle}>{title}</Text>
          </View>
        ) : <TextTitle>{title}</TextTitle>}
        {subtitle ? <TextSubtitle>{subtitle}</TextSubtitle> : null}
      </View> : null}
      {children}
    </>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={withinTabs ? ['top', 'left', 'right'] : ['top', 'bottom', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.keyboard}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {scroll ? (
          <ScrollView
            contentContainerStyle={[styles.content, footer ? styles.withFooter : undefined, contentStyle]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {content}
          </ScrollView>
        ) : <View style={[styles.content, contentStyle]}>{content}</View>}
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function TextTitle({ children }: PropsWithChildren) {
  return <Text accessibilityRole="header" style={styles.title}>{children}</Text>;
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
    paddingHorizontal: Spacing.six,
    paddingTop: Spacing.six,
    paddingBottom: Spacing.six,
    gap: Spacing.three,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  heading: { gap: Spacing.one, marginBottom: Spacing.two },
  detailHeading: { flexDirection: 'row', alignItems: 'center', marginLeft: -Spacing.two },
  back: { width: 44, minHeight: 44, justifyContent: 'center' },
  detailTitle: { flex: 1, marginLeft: -Spacing.three, color: Colors.navy, fontSize: 19, fontWeight: '700' },
  title: { color: Colors.navy, fontSize: 27, fontWeight: '700', letterSpacing: -0.5 },
  subtitle: { color: Colors.muted, fontSize: 15, lineHeight: 21 },
  withFooter: { paddingBottom: Spacing.two },
  footer: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: Spacing.six, paddingTop: Spacing.two, paddingBottom: Spacing.four },
});

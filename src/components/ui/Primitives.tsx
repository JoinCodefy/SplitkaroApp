import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppRadius, AppSpacing, cardShadow, type AppPalette } from '@/theme/tokens';

export function ScreenContainer({
  palette,
  children,
  scroll = true,
  footer,
  contentStyle,
}: {
  palette: AppPalette;
  children: React.ReactNode;
  scroll?: boolean;
  footer?: React.ReactNode;
  contentStyle?: ViewStyle;
}) {
  const inner = scroll ? (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.scrollContent, contentStyle]}
      showsVerticalScrollIndicator={false}>
      <View style={styles.maxWidthWrap}>{children}</View>
    </ScrollView>
  ) : (
    <View style={[styles.flexOne, styles.maxWidthWrap, contentStyle]}>{children}</View>
  );

  return (
    <SafeAreaView
      edges={['bottom', 'left', 'right']}
      style={[styles.screenRoot, { backgroundColor: palette.background }]}>
      <KeyboardAvoidingView
        style={styles.flexOne}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {inner}
        {footer ? (
          <View
            style={[
              styles.footerBar,
              {
                backgroundColor: palette.surface,
                borderTopColor: palette.border,
              },
            ]}>
            <View style={styles.maxWidthWrap}>{footer}</View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Card({
  palette,
  children,
  style,
  onPress,
  accessibilityLabel,
}: {
  palette: AppPalette;
  children: React.ReactNode;
  style?: ViewStyle;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const baseStyle: ViewStyle[] = [
    styles.card,
    {
      backgroundColor: palette.surface,
      borderColor: palette.border,
    },
    cardShadow(palette) as ViewStyle,
    ...(style ? [style] : []),
  ];

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={({ pressed }) => [baseStyle, pressed && { opacity: 0.88 }]}>
        {children}
      </Pressable>
    );
  }

  return <View style={baseStyle}>{children}</View>;
}

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';

export function Button({
  palette,
  title,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  style,
}: {
  palette: AppPalette;
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const isDisabled = disabled || loading;

  const bgMap: Record<ButtonVariant, string> = {
    primary: palette.primary,
    secondary: palette.primarySoft,
    outline: 'transparent',
    danger: palette.negative,
    ghost: 'transparent',
  };

  const textMap: Record<ButtonVariant, string> = {
    primary: palette.primaryText,
    secondary: palette.primary,
    outline: palette.text,
    danger: '#FFFFFF',
    ghost: palette.primary,
  };

  const borderColor =
    variant === 'outline'
      ? palette.borderStrong
      : variant === 'secondary'
        ? 'transparent'
        : 'transparent';

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: bgMap[variant],
          borderColor,
          borderWidth: variant === 'outline' ? 1 : 0,
          opacity: isDisabled ? 0.55 : pressed ? 0.85 : 1,
        },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator size="small" color={textMap[variant]} />
      ) : (
        <>
          {icon ? (
            <Ionicons name={icon} size={18} color={textMap[variant]} style={styles.btnIcon} />
          ) : null}
          <Text style={[styles.buttonText, { color: textMap[variant] }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function InputField({
  palette,
  label,
  error,
  rightElement,
  style,
  ...props
}: TextInputProps & {
  palette: AppPalette;
  label?: string;
  error?: string | null;
  rightElement?: React.ReactNode;
}) {
  return (
    <View style={styles.inputGroup}>
      {label ? (
        <Text style={[styles.inputLabel, { color: palette.textSecondary }]}>{label}</Text>
      ) : null}
      <View
        style={[
          styles.inputBox,
          {
            backgroundColor: palette.surfaceMuted,
            borderColor: error ? palette.negative : palette.border,
          },
        ]}>
        <TextInput
          placeholderTextColor={palette.textMuted}
          style={[styles.inputControl, { color: palette.text }, style]}
          {...props}
        />
        {rightElement}
      </View>
      {error ? <Text style={[styles.errorText, { color: palette.negative }]}>{error}</Text> : null}
    </View>
  );
}

export function Badge({
  label,
  color,
  backgroundColor,
}: {
  label: string;
  color: string;
  backgroundColor: string;
}) {
  return (
    <View style={[styles.badge, { backgroundColor }]}>
      <Text style={[styles.badgeText, { color }]}>{label}</Text>
    </View>
  );
}

export function Avatar({
  name,
  palette,
  size = 40,
  highlighted = false,
}: {
  name: string;
  palette: AppPalette;
  size?: number;
  highlighted?: boolean;
}) {
  const initial = (name.trim()[0] ?? '?').toUpperCase();
  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: highlighted ? palette.primary : palette.primarySoft,
        },
      ]}>
      <Text
        style={{
          color: highlighted ? palette.primaryText : palette.primary,
          fontSize: Math.round(size * 0.42),
          fontWeight: '700',
        }}>
        {initial}
      </Text>
    </View>
  );
}

export function SectionHeader({
  title,
  actionLabel,
  onAction,
  palette,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  palette: AppPalette;
}) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={[styles.sectionTitle, { color: palette.text }]}>{title}</Text>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} hitSlop={8}>
          <Text style={[styles.sectionAction, { color: palette.primary }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function EmptyState({
  palette,
  icon,
  title,
  subtitle,
  actionTitle,
  onAction,
}: {
  palette: AppPalette;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  actionTitle?: string;
  onAction?: () => void;
}) {
  return (
    <Card palette={palette} style={styles.emptyCard}>
      <View style={[styles.emptyIconCircle, { backgroundColor: palette.primarySoft }]}>
        <Ionicons name={icon} size={32} color={palette.primary} />
      </View>
      <Text style={[styles.emptyTitle, { color: palette.text }]}>{title}</Text>
      <Text style={[styles.emptySubtitle, { color: palette.textSecondary }]}>{subtitle}</Text>
      {actionTitle && onAction ? (
        <Button
          palette={palette}
          title={actionTitle}
          onPress={onAction}
          style={{ marginTop: AppSpacing.md, minWidth: 180 }}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
  },
  flexOne: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: AppSpacing.lg,
    paddingTop: AppSpacing.md,
    paddingBottom: AppSpacing.xxl,
  },
  maxWidthWrap: {
    width: '100%',
    maxWidth: 820,
    alignSelf: 'center',
  },
  footerBar: {
    borderTopWidth: 1,
    paddingHorizontal: AppSpacing.lg,
    paddingVertical: AppSpacing.md,
  },
  card: {
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    padding: AppSpacing.lg,
  },
  button: {
    minHeight: 46,
    borderRadius: AppRadius.md,
    paddingHorizontal: AppSpacing.lg,
    paddingVertical: AppSpacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnIcon: {
    marginRight: AppSpacing.sm,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '600',
  },
  inputGroup: {
    marginBottom: AppSpacing.md,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  inputBox: {
    borderRadius: AppRadius.md,
    borderWidth: 1,
    minHeight: 46,
    paddingHorizontal: AppSpacing.md,
    flexDirection: 'row',
    alignItems: 'center',
  },
  inputControl: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 10,
  },
  errorText: {
    fontSize: 12,
    marginTop: 4,
    fontWeight: '500',
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: AppRadius.full,
    alignSelf: 'flex-start',
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: AppSpacing.sm,
    marginTop: AppSpacing.md,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  sectionAction: {
    fontSize: 14,
    fontWeight: '600',
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: AppSpacing.xxl,
    paddingHorizontal: AppSpacing.xl,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: AppSpacing.md,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
});

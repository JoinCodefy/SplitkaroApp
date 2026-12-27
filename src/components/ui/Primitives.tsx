import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  type StyleProp,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AppRadius,
  AppSpacing,
  cardShadow,
  getAvatarSwatch,
  type AppPalette,
} from '@/theme/tokens';
import { triggerHaptic } from '@/utils/haptics';

export function useResponsiveLayout() {
  const { width } = useWindowDimensions();
  return {
    width,
    isTiny: width < 360,
    isCompact: width < 480,
    isTablet: width >= 768,
    stackButtons: width < 400,
    horizontalPadding: width < 390 ? 12 : AppSpacing.lg,
    cardPadding: width < 390 ? 14 : AppSpacing.lg,
  };
}

const OUTER_LAYOUT_KEYS = new Set<keyof ViewStyle>([
  'flex',
  'flexGrow',
  'flexShrink',
  'flexBasis',
  'width',
  'minWidth',
  'maxWidth',
  'alignSelf',
  'margin',
  'marginTop',
  'marginBottom',
  'marginLeft',
  'marginRight',
  'marginHorizontal',
  'marginVertical',
  'marginStart',
  'marginEnd',
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'zIndex',
]);

function splitScalePressableStyle(style?: StyleProp<ViewStyle>): {
  outerStyle: ViewStyle;
  innerStyle: ViewStyle;
} {
  const flattened = StyleSheet.flatten(style);
  const outerObj: Record<string, unknown> = {};
  const innerObj: Record<string, unknown> = {};

  if (flattened) {
    for (const [key, val] of Object.entries(flattened)) {
      if (val === undefined) continue;
      if (OUTER_LAYOUT_KEYS.has(key as keyof ViewStyle)) {
        outerObj[key] = val;
      } else {
        innerObj[key] = val;
      }
    }
  }

  const hasFlexSizing =
    outerObj.flex !== undefined ||
    outerObj.flexGrow !== undefined ||
    outerObj.flexBasis !== undefined;

  if (hasFlexSizing || outerObj.width !== undefined) {
    innerObj.width = '100%';
  }
  if (hasFlexSizing) {
    innerObj.flexGrow = 1;
    if (outerObj.minWidth === undefined) {
      outerObj.minWidth = 0;
    }
  }

  return {
    outerStyle: outerObj as ViewStyle,
    innerStyle: innerObj as ViewStyle,
  };
}

export function ScalePressable({
  onPress,
  disabled,
  accessibilityRole = 'button',
  accessibilityLabel,
  style,
  children,
}: {
  onPress?: () => void;
  disabled?: boolean;
  accessibilityRole?: 'button' | 'tab' | 'none';
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const [scale] = useState(() => new Animated.Value(1));
  const { outerStyle, innerStyle } = splitScalePressableStyle(style);

  const animateTo = (val: number) => {
    Animated.spring(scale, {
      toValue: val,
      useNativeDriver: true,
      speed: 40,
      bounciness: 6,
    }).start();
  };

  return (
    <Pressable
      onPress={() => {
        if (disabled || !onPress) return;
        triggerHaptic('selection');
        onPress();
      }}
      onPressIn={() => {
        if (!disabled) animateTo(0.975);
      }}
      onPressOut={() => animateTo(1)}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        outerStyle,
        Platform.OS === 'web' ? ({ cursor: disabled ? 'default' : 'pointer' } as ViewStyle) : null,
        pressed && !disabled ? { opacity: 0.94 } : null,
      ]}>
      <Animated.View style={[innerStyle, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

export function ScreenContainer({
  palette,
  children,
  scroll = true,
  inTab = false,
  onRefresh,
  footer,
  floatingAction,
  contentStyle,
}: {
  palette: AppPalette;
  children: React.ReactNode;
  scroll?: boolean;
  inTab?: boolean;
  onRefresh?: () => Promise<void> | void;
  footer?: React.ReactNode;
  floatingAction?: React.ReactNode;
  contentStyle?: ViewStyle;
}) {
  const { horizontalPadding } = useResponsiveLayout();
  const insets = useSafeAreaInsets();
  const bottomInset = inTab ? 0 : insets.bottom;
  const fabBottom = Math.max(AppSpacing.md, bottomInset + 12);

  const [refreshing, setRefreshing] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const scrollOffsetRef = useRef(0);
  const touchStartYRef = useRef<number | null>(null);
  const pullThreshold = 54;

  const triggerRefresh = async () => {
    if (!onRefresh || refreshing) return;
    setRefreshing(true);
    triggerHaptic('light');
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
      setPullDistance(0);
    }
  };

  const resetPull = () => {
    touchStartYRef.current = null;
    if (pullDistance >= pullThreshold && !refreshing && onRefresh) {
      void triggerRefresh();
    } else {
      setPullDistance(0);
    }
  };

  const webPullIndicator =
    Platform.OS === 'web' && onRefresh && (pullDistance > 10 || refreshing) ? (
      <View
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          paddingVertical: 8,
          marginBottom: 8,
          flexDirection: 'row',
          gap: 8,
          borderRadius: AppRadius.full,
          backgroundColor: palette.primarySoft,
          alignSelf: 'center',
          paddingHorizontal: 14,
        }}>
        {refreshing ? (
          <ActivityIndicator size="small" color={palette.primary} />
        ) : (
          <Ionicons
            name={pullDistance >= pullThreshold ? 'refresh-circle' : 'arrow-down-circle-outline'}
            size={18}
            color={palette.primary}
          />
        )}
        <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '700' }}>
          {refreshing
            ? 'Syncing...'
            : pullDistance >= pullThreshold
              ? 'Release to sync'
              : 'Pull to sync'}
        </Text>
      </View>
    ) : null;

  const inner = scroll ? (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16}
      onScroll={(e) => {
        scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
      }}
      refreshControl={
        Platform.OS !== 'web' && onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void triggerRefresh()}
            tintColor={palette.primary}
            colors={[palette.primary]}
          />
        ) : undefined
      }
      onTouchStart={(e) => {
        if (Platform.OS !== 'web' || !onRefresh || refreshing) return;
        if (scrollOffsetRef.current <= 2) {
          touchStartYRef.current = e.nativeEvent?.pageY ?? null;
        }
      }}
      onTouchMove={(e) => {
        if (Platform.OS !== 'web' || !onRefresh || refreshing || touchStartYRef.current === null) {
          return;
        }
        if (scrollOffsetRef.current > 2) {
          touchStartYRef.current = null;
          setPullDistance(0);
          return;
        }
        const dy = (e.nativeEvent?.pageY ?? touchStartYRef.current) - touchStartYRef.current;
        if (dy > 8) {
          setPullDistance(Math.min(76, Math.round((dy - 8) * 0.55)));
        } else {
          setPullDistance(0);
        }
      }}
      onTouchEnd={resetPull}
      onTouchCancel={resetPull}
      contentContainerStyle={[
        styles.scrollContent,
        {
          paddingHorizontal: horizontalPadding,
          paddingBottom: floatingAction
            ? 88 + fabBottom
            : Math.max(AppSpacing.xxl, bottomInset + AppSpacing.lg),
        },
        contentStyle,
      ]}
      showsVerticalScrollIndicator={false}>
      <View style={styles.maxWidthWrap}>
        {webPullIndicator}
        {children}
      </View>
    </ScrollView>
  ) : (
    <View style={[styles.flexOne, styles.maxWidthWrap, contentStyle]}>{children}</View>
  );

  return (
    <SafeAreaView
      edges={inTab ? ['left', 'right'] : ['bottom', 'left', 'right']}
      style={[styles.screenRoot, { backgroundColor: palette.background }]}>
      <KeyboardAvoidingView
        style={styles.flexOne}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {inner}
        {floatingAction ? (
          <View
            pointerEvents="box-none"
            style={[
              styles.fabContainer,
              { paddingHorizontal: horizontalPadding, bottom: fabBottom },
            ]}>
            <View style={styles.maxWidthWrapFab}>{floatingAction}</View>
          </View>
        ) : null}
        {footer ? (
          <View
            style={[
              styles.footerBar,
              {
                paddingHorizontal: horizontalPadding,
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

export function GradientHeroCard({
  palette,
  children,
  style,
}: {
  palette: AppPalette;
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  const { isCompact } = useResponsiveLayout();
  return (
    <View style={[styles.heroOuter, cardShadow(palette) as ViewStyle, style]}>
      <LinearGradient
        colors={[palette.gradientStart, palette.gradientMid, palette.gradientEnd]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.heroGradient, { padding: isCompact ? AppSpacing.lg : AppSpacing.xl }]}>
        <View style={[styles.orbOne]} pointerEvents="none" />
        <View style={[styles.orbTwo]} pointerEvents="none" />
        {children}
      </LinearGradient>
    </View>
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
  const { cardPadding } = useResponsiveLayout();
  const baseStyle: ViewStyle[] = [
    styles.card,
    {
      padding: cardPadding,
      backgroundColor: palette.surface,
      borderColor: palette.border,
    },
    cardShadow(palette) as ViewStyle,
    ...(style ? [style] : []),
  ];

  if (onPress) {
    return (
      <ScalePressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={baseStyle}>
        {children}
      </ScalePressable>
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
    outline: palette.surface,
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
    <ScalePressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={[
        styles.button,
        {
          backgroundColor: bgMap[variant],
          borderColor,
          borderWidth: variant === 'outline' ? 1 : 0,
          opacity: isDisabled ? 0.55 : 1,
        },
        ...(variant === 'primary' ? [cardShadow(palette) as ViewStyle] : []),
        ...(style ? [style] : []),
      ]}>
      {loading ? (
        <ActivityIndicator size="small" color={textMap[variant]} />
      ) : (
        <>
          {icon ? (
            <Ionicons name={icon} size={18} color={textMap[variant]} style={styles.btnIcon} />
          ) : null}
          <Text
            style={[styles.buttonText, { color: textMap[variant] }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.82}>
            {title}
          </Text>
        </>
      )}
    </ScalePressable>
  );
}

export function FloatingActionPill({
  palette,
  title,
  icon,
  onPress,
}: {
  palette: AppPalette;
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) {
  return (
    <ScalePressable
      onPress={onPress}
      accessibilityLabel={title}
      style={[
        styles.fabPill,
        {
          backgroundColor: palette.primary,
        },
        cardShadow(palette) as ViewStyle,
      ]}>
      <Ionicons name={icon} size={20} color={palette.primaryText} />
      <Text style={[styles.fabText, { color: palette.primaryText }]}>{title}</Text>
    </ScalePressable>
  );
}

export function SegmentedControl<T extends string>({
  palette,
  options,
  value,
  onChange,
}: {
  palette: AppPalette;
  options: { id: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
}) {
  const { isCompact } = useResponsiveLayout();
  const useTwoColGrid = isCompact && options.length >= 4;

  return (
    <View
      style={[
        styles.segmentTrack,
        useTwoColGrid ? styles.segmentTrackWrap : null,
        { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
      ]}>
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <Pressable
            key={opt.id}
            onPress={() => {
              triggerHaptic('selection');
              onChange(opt.id);
            }}
            style={[
              styles.segmentItem,
              useTwoColGrid ? styles.segmentItemGrid : null,
              active
                ? [
                    styles.segmentItemActive,
                    { backgroundColor: palette.surface },
                    cardShadow(palette) as ViewStyle,
                  ]
                : null,
            ]}>
            <Text
              style={{
                fontSize: isCompact ? 12 : 13,
                fontWeight: active ? '700' : '600',
                color: active ? palette.primary : palette.textSecondary,
                textAlign: 'center',
              }}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              numberOfLines={1}>
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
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
  borderColor,
}: {
  name: string;
  palette: AppPalette;
  size?: number;
  highlighted?: boolean;
  borderColor?: string;
}) {
  const initial = (name.trim()[0] ?? '?').toUpperCase();
  const swatch = getAvatarSwatch(name, palette.mode);

  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: highlighted ? palette.primary : swatch.bg,
          borderWidth: borderColor ? 2 : 0,
          borderColor,
        },
      ]}>
      <Text
        style={{
          color: highlighted ? palette.primaryText : swatch.fg,
          fontSize: Math.round(size * 0.42),
          fontWeight: '800',
        }}>
        {initial}
      </Text>
    </View>
  );
}

export function AvatarStack({
  names,
  palette,
  size = 26,
  maxVisible = 4,
}: {
  names: string[];
  palette: AppPalette;
  size?: number;
  maxVisible?: number;
}) {
  const shown = names.slice(0, maxVisible);
  const extra = Math.max(0, names.length - maxVisible);

  return (
    <View style={styles.avatarStack}>
      {shown.map((n, idx) => (
        <View
          key={`${n}-${idx}`}
          style={{ marginLeft: idx === 0 ? 0 : -Math.round(size * 0.32), zIndex: 10 - idx }}>
          <Avatar name={n} palette={palette} size={size} borderColor={palette.surface} />
        </View>
      ))}
      {extra > 0 ? (
        <View
          style={[
            styles.extraCountBubble,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: palette.surfaceMuted,
              borderColor: palette.surface,
              marginLeft: -Math.round(size * 0.32),
            },
          ]}>
          <Text style={{ color: palette.textSecondary, fontSize: 10, fontWeight: '800' }}>
            +{extra}
          </Text>
        </View>
      ) : null}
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
        <Ionicons name={icon} size={34} color={palette.primary} />
      </View>
      <Text style={[styles.emptyTitle, { color: palette.text }]}>{title}</Text>
      <Text style={[styles.emptySubtitle, { color: palette.textSecondary }]}>{subtitle}</Text>
      {actionTitle && onAction ? (
        <Button
          palette={palette}
          title={actionTitle}
          icon="add-circle-outline"
          onPress={onAction}
          style={{ marginTop: AppSpacing.lg, minWidth: 190 }}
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
    maxWidth: 860,
    alignSelf: 'center',
    minWidth: 0,
  },
  fabContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: AppSpacing.lg,
    paddingHorizontal: AppSpacing.lg,
    alignItems: 'flex-end',
  },
  maxWidthWrapFab: {
    width: '100%',
    maxWidth: 860,
    alignSelf: 'center',
    alignItems: 'flex-end',
  },
  fabPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: AppRadius.full,
  },
  fabText: {
    fontSize: 15,
    fontWeight: '700',
  },
  footerBar: {
    borderTopWidth: 1,
    paddingHorizontal: AppSpacing.lg,
    paddingVertical: AppSpacing.md,
  },
  heroOuter: {
    borderRadius: AppRadius.xl,
    overflow: 'hidden',
    width: '100%',
  },
  heroGradient: {
    padding: AppSpacing.xl,
    overflow: 'hidden',
    position: 'relative',
  },
  orbOne: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: 'rgba(255,255,255,0.09)',
    top: -60,
    right: -40,
  },
  orbTwo: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(255,255,255,0.07)',
    bottom: -45,
    left: -20,
  },
  card: {
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    padding: AppSpacing.lg,
    width: '100%',
    minWidth: 0,
  },
  button: {
    minHeight: 46,
    borderRadius: AppRadius.md,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: AppSpacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 0,
  },
  btnIcon: {
    marginRight: AppSpacing.xs,
    flexShrink: 0,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'center',
  },
  segmentTrack: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: AppRadius.md,
    borderWidth: 1,
    gap: 4,
    width: '100%',
  },
  segmentTrackWrap: {
    flexWrap: 'wrap',
  },
  segmentItem: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: AppRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentItemGrid: {
    flex: 0,
    flexBasis: '46%',
    flexGrow: 1,
    minHeight: 38,
  },
  segmentItemActive: {
    borderRadius: AppRadius.sm,
  },
  inputGroup: {
    marginBottom: AppSpacing.md,
    width: '100%',
    minWidth: 0,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  inputBox: {
    borderRadius: AppRadius.md,
    borderWidth: 1,
    minHeight: 48,
    paddingHorizontal: AppSpacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    minWidth: 0,
  },
  inputControl: {
    flex: 1,
    minWidth: 0,
    fontSize: 16,
    paddingVertical: 11,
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
    fontWeight: '700',
  },
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarStack: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  extraCountBubble: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: AppSpacing.sm,
    marginTop: AppSpacing.md,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  sectionAction: {
    fontSize: 13,
    fontWeight: '700',
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: AppSpacing.xxl,
    paddingHorizontal: AppSpacing.xl,
  },
  emptyIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: AppSpacing.md,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
});

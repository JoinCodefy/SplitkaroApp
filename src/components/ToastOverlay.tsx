import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '@/state/AppContext';
import { AppRadius, AppSpacing, cardShadow } from '@/theme/tokens';

export function ToastOverlay() {
  const { toast, palette } = useApp();
  const insets = useSafeAreaInsets();
  if (!toast) return null;

  const isError = toast.tone === 'error';
  const bg = isError ? palette.negative : palette.text;
  const fg = isError ? '#FFFFFF' : palette.background;

  return (
    <View
      pointerEvents="none"
      style={[
        styles.wrapper,
        { top: Platform.OS === 'web' ? 16 : Math.max(insets.top + 8, 16) },
      ]}>
      <View
        style={[
          styles.pill,
          { backgroundColor: bg },
          cardShadow(palette) as object,
        ]}>
        <Ionicons
          name={isError ? 'alert-circle' : 'checkmark-circle'}
          size={18}
          color={isError ? '#FFFFFF' : palette.primaryBright}
          style={{ flexShrink: 0 }}
        />
        <Text style={[styles.text, { color: fg }]}>{toast.message}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: AppSpacing.md,
    right: AppSpacing.md,
    alignItems: 'center',
    zIndex: 9999,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: AppRadius.full,
    maxWidth: '100%',
  },
  text: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
});

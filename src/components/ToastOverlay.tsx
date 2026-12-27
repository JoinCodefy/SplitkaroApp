import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useApp } from '@/state/AppContext';
import { AppRadius, AppSpacing, cardShadow } from '@/theme/tokens';

export function ToastOverlay() {
  const { toast, palette } = useApp();
  if (!toast) return null;

  const isError = toast.tone === 'error';
  const bg = isError ? palette.negative : palette.text;
  const fg = isError ? '#FFFFFF' : palette.background;

  return (
    <View pointerEvents="none" style={styles.wrapper}>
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
        />
        <Text style={[styles.text, { color: fg }]}>{toast.message}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    top: Platform.OS === 'web' ? 18 : 54,
    left: AppSpacing.lg,
    right: AppSpacing.lg,
    alignItems: 'center',
    zIndex: 9999,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: AppRadius.full,
    maxWidth: 420,
  },
  text: {
    fontSize: 13,
    fontWeight: '700',
  },
});

import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { useApp } from '@/state/AppContext';
import { AppRadius, AppSpacing } from '@/theme/tokens';

export function SyncStatusPill({ compact = false }: { compact?: boolean }) {
  const { syncState, syncNow, palette, t } = useApp();

  let bg = palette.primarySoft;
  let fg = palette.primary;
  let icon: keyof typeof Ionicons.glyphMap = 'cloud-done-outline';
  let label: string = t.common.synced;

  if (!syncState.isOnline || syncState.status === 'offline') {
    bg = palette.warningSoft;
    fg = palette.warning;
    icon = 'cloud-offline-outline';
    label = t.common.offline;
  } else if (syncState.status === 'syncing') {
    bg = palette.infoSoft;
    fg = palette.info;
    label = t.common.syncing;
  } else if (syncState.failedCount > 0 || syncState.status === 'error') {
    bg = palette.negativeSoft;
    fg = palette.negative;
    icon = 'alert-circle-outline';
    label = `${syncState.failedCount || 1} ${t.common.retry}`;
  } else if (syncState.pendingCount > 0) {
    bg = palette.warningSoft;
    fg = palette.warning;
    icon = 'sync-outline';
    label = `${syncState.pendingCount} ${t.common.pendingSync}`;
  }

  return (
    <Pressable
      onPress={() => void syncNow()}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.pill,
        { backgroundColor: bg, opacity: pressed ? 0.8 : 1 },
      ]}>
      {syncState.status === 'syncing' ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <Ionicons name={icon} size={15} color={fg} />
      )}
      {!compact ? <Text style={[styles.text, { color: fg }]}>{label}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.xs,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: AppRadius.full,
  },
  text: {
    fontSize: 12,
    fontWeight: '600',
  },
});

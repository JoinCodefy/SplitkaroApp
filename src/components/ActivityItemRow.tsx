import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatMoney } from '@/domain/money';
import type { ActivityLogRecord, CurrencyCode, GroupMemberRecord } from '@/domain/types';
import { AppSpacing } from '@/theme/tokens';
import { useApp } from '@/state/AppContext';

export function formatActivitySummary(
  log: ActivityLogRecord,
  members: GroupMemberRecord[],
  groupName?: string,
): { title: string; subtitle: string; icon: keyof typeof Ionicons.glyphMap } {
  const actor =
    members.find((m) => m.id === log.actorMemberId)?.displayName ??
    (log.payload.display_name ? String(log.payload.display_name) : 'Member');

  const currency = (log.payload.currency as CurrencyCode | undefined) ?? 'INR';
  const amountMinor =
    typeof log.payload.amount_minor === 'number' ? log.payload.amount_minor : null;
  const formattedAmt = amountMinor !== null ? formatMoney(amountMinor, currency) : '';
  const desc = log.payload.description ? String(log.payload.description) : '';
  const prefix = groupName ? `${groupName} · ` : '';

  switch (log.action) {
    case 'group_created':
      return {
        title: `${actor} created group "${String(log.payload.name ?? '')}"`,
        subtitle: `${prefix}${String(log.payload.currency ?? 'INR')}`,
        icon: 'sparkles-outline',
      };
    case 'group_updated':
      return {
        title: `${actor} updated group "${String(log.payload.name ?? '')}"`,
        subtitle: `${prefix}Group settings`,
        icon: 'settings-outline',
      };
    case 'group_deleted':
      return {
        title: `${actor} deleted group "${String(log.payload.name ?? '')}"`,
        subtitle: `${prefix}Tombstone`,
        icon: 'trash-outline',
      };
    case 'member_added':
      return {
        title: `${actor} added ${String(log.payload.display_name ?? 'a member')}`,
        subtitle: `${prefix}Membership`,
        icon: 'person-add-outline',
      };
    case 'member_joined':
      return {
        title: `${String(log.payload.display_name ?? actor)} joined via invite`,
        subtitle: `${prefix}Membership`,
        icon: 'enter-outline',
      };
    case 'member_updated':
      return {
        title: `${actor} updated ${String(log.payload.display_name ?? 'member')}`,
        subtitle: `${prefix}Role: ${String(log.payload.role ?? 'member')}`,
        icon: 'person-outline',
      };
    case 'member_removed':
      return {
        title: `${actor} removed ${String(log.payload.display_name ?? 'member')}`,
        subtitle: `${prefix}Membership`,
        icon: 'person-remove-outline',
      };
    case 'invite_rotated':
      return {
        title: `${actor} generated a new invite link`,
        subtitle: `${prefix}Code hint ••${String(log.payload.code_hint ?? '')}`,
        icon: 'qr-code-outline',
      };
    case 'invites_revoked':
      return {
        title: `${actor} revoked active invite links`,
        subtitle: `${prefix}Security`,
        icon: 'shield-checkmark-outline',
      };
    case 'expense_created':
      return {
        title: `${actor} added "${desc}" (${formattedAmt})`,
        subtitle: `${prefix}Expense added`,
        icon: 'receipt-outline',
      };
    case 'expense_updated':
      return {
        title: `${actor} updated "${desc}" (${formattedAmt})`,
        subtitle: `${prefix}Rev ${String(log.payload.revision ?? '')}`,
        icon: 'create-outline',
      };
    case 'expense_deleted':
      return {
        title: `${actor} deleted "${desc}" (${formattedAmt})`,
        subtitle: `${prefix}Expense removed`,
        icon: 'trash-outline',
      };
    case 'settlement_recorded':
      return {
        title: `${actor} recorded settlement of ${formattedAmt}`,
        subtitle: `${prefix}Payment settled`,
        icon: 'checkmark-done-circle-outline',
      };
    case 'settlement_deleted':
      return {
        title: `${actor} removed settlement of ${formattedAmt}`,
        subtitle: `${prefix}Settlement deleted`,
        icon: 'close-circle-outline',
      };
    default:
      return {
        title: `${actor}: ${log.action}`,
        subtitle: prefix.replace(/ · $/, ''),
        icon: 'time-outline',
      };
  }
}

export function ActivityItemRow({
  log,
  members,
  groupName,
}: {
  log: ActivityLogRecord;
  members: GroupMemberRecord[];
  groupName?: string;
}) {
  const { palette } = useApp();
  const info = formatActivitySummary(log, members, groupName);
  const timeLabel = new Date(log.createdAt).toLocaleString();

  return (
    <View style={[styles.row, { borderBottomColor: palette.border }]}>
      <View style={[styles.iconBox, { backgroundColor: palette.primarySoft }]}>
        <Ionicons name={info.icon} size={18} color={palette.primary} />
      </View>
      <View style={styles.content}>
        <Text style={[styles.title, { color: palette.text }]}>{info.title}</Text>
        <Text style={[styles.meta, { color: palette.textMuted }]}>
          {info.subtitle ? `${info.subtitle} · ` : ''}
          {timeLabel}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: AppSpacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: AppSpacing.md,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginTop: 2,
  },
  content: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  meta: {
    fontSize: 12,
    marginTop: 2,
  },
});

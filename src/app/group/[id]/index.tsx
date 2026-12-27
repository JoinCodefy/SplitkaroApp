import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import React, { useCallback, useLayoutEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SyncStatusPill } from '@/components/SyncStatusPill';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  ScreenContainer,
  SectionHeader,
} from '@/components/ui/Primitives';
import { EXPENSE_CATEGORY_META } from '@/domain/categories';
import { formatMoney } from '@/domain/money';
import { calculateGroupBalances } from '@/domain/settlement';
import type { GroupSnapshot } from '@/domain/types';
import { useApp } from '@/state/AppContext';
import { AppRadius, AppSpacing } from '@/theme/tokens';

export default function GroupDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const navigation = useNavigation();
  const { repo, palette, t, identity } = useApp();
  const [snapshot, setSnapshot] = useState<GroupSnapshot | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSnapshot = useCallback(async () => {
    if (!id) return;
    const snap = await repo.getGroupSnapshot(id);
    setSnapshot(snap);
    setLoading(false);
  }, [id, repo]);

  useFocusEffect(
    useCallback(() => {
      void loadSnapshot();
    }, [loadSnapshot]),
  );

  useLayoutEffect(() => {
    if (snapshot?.group.name) {
      navigation.setOptions({
        title: snapshot.group.name,
        headerRight: () => <SyncStatusPill compact />,
      });
    }
  }, [navigation, snapshot?.group.name]);

  if (loading || !snapshot) {
    return (
      <ScreenContainer palette={palette}>
        <EmptyState
          palette={palette}
          icon="hourglass-outline"
          title={t.common.loading}
          subtitle=""
        />
      </ScreenContainer>
    );
  }

  const { group, members, expenses, settlements } = snapshot;
  const report = calculateGroupBalances(group.currency, members, expenses, settlements);
  const myMember =
    members.find((m) => m.userId === identity?.userId) ??
    members.find((m) => m.role === 'owner') ??
    null;
  const myBalance = myMember
    ? report.memberBalances.find((b) => b.memberId === myMember.id)?.netBalanceMinor ?? 0
    : 0;

  const memberName = (memberId: string) =>
    members.find((m) => m.id === memberId)?.displayName ?? 'Member';

  const quickActions: {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    route: string;
  }[] = [
    { label: t.groupDetail.settleUp, icon: 'swap-horizontal-outline', route: `/group/${group.id}/settle` },
    { label: t.groupDetail.inviteQr, icon: 'qr-code-outline', route: `/group/${group.id}/invite` },
    { label: t.groupDetail.members, icon: 'people-outline', route: `/group/${group.id}/members` },
    { label: t.groupDetail.activity, icon: 'time-outline', route: `/group/${group.id}/activity` },
    { label: t.groupDetail.settings, icon: 'settings-outline', route: `/group/${group.id}/settings` },
  ];

  return (
    <ScreenContainer
      palette={palette}
      footer={
        <Button
          palette={palette}
          title={t.groupDetail.addExpense}
          icon="add-circle-outline"
          onPress={() => router.push(`/group/${group.id}/expense/add`)}
        />
      }>
      <Card
        palette={palette}
        style={{
          backgroundColor: palette.primary,
          borderColor: palette.primaryDark,
          marginBottom: AppSpacing.md,
        }}>
        <View style={styles.heroTopRow}>
          <View>
            <Text style={styles.heroLabel}>{t.groupDetail.totalSpend}</Text>
            <Text style={styles.heroAmount}>
              {formatMoney(report.totalGroupExpensesMinor, group.currency)}
            </Text>
          </View>
          <Badge
            label={`${t.groupTypes[group.type]} · ${group.currency}`}
            color="#FFFFFF"
            backgroundColor="rgba(0,0,0,0.22)"
          />
        </View>
        <View style={styles.heroNetBar}>
          <Text style={styles.heroNetText}>
            {myBalance > 0
              ? `${t.home.youAreOwed} ${formatMoney(myBalance, group.currency)}`
              : myBalance < 0
                ? `${t.home.youOwe} ${formatMoney(Math.abs(myBalance), group.currency)}`
                : t.common.settledUp}
          </Text>
        </View>
      </Card>

      <View style={styles.quickActionGrid}>
        {quickActions.map((act) => (
          <Pressable
            key={act.route}
            onPress={() => router.push(act.route as never)}
            style={[
              styles.quickActionBtn,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}>
            <Ionicons name={act.icon} size={20} color={palette.primary} />
            <Text style={[styles.quickActionText, { color: palette.text }]} numberOfLines={1}>
              {act.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <SectionHeader
        title={t.groupDetail.memberBalances}
        actionLabel={t.groupDetail.settleUp}
        onAction={() => router.push(`/group/${group.id}/settle`)}
        palette={palette}
      />

      <Card palette={palette} style={{ marginBottom: AppSpacing.md }}>
        <View style={{ gap: AppSpacing.sm }}>
          {report.memberBalances.map((b) => {
            const isPositive = b.netBalanceMinor > 0;
            const isNegative = b.netBalanceMinor < 0;
            const color = isPositive
              ? palette.positive
              : isNegative
                ? palette.negative
                : palette.textMuted;

            return (
              <View key={b.memberId} style={styles.balanceRow}>
                <Avatar
                  name={b.displayName}
                  palette={palette}
                  size={34}
                  highlighted={b.memberId === myMember?.id}
                />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: palette.text, fontWeight: '600', fontSize: 14 }}>
                    {b.displayName}
                    {b.memberId === myMember?.id ? ` (${t.common.you})` : ''}
                  </Text>
                  <Text style={{ color: palette.textMuted, fontSize: 11 }}>
                    Paid {formatMoney(b.totalPaidMinor, group.currency)} · Share{' '}
                    {formatMoney(b.totalShareMinor, group.currency)}
                  </Text>
                </View>
                <Text style={{ color, fontWeight: '700', fontSize: 14 }}>
                  {isPositive
                    ? `+${formatMoney(b.netBalanceMinor, group.currency)}`
                    : isNegative
                      ? formatMoney(b.netBalanceMinor, group.currency)
                      : t.common.settledUp}
                </Text>
              </View>
            );
          })}
        </View>
      </Card>

      <SectionHeader title={t.groupDetail.expenses} palette={palette} />

      {expenses.length === 0 ? (
        <EmptyState
          palette={palette}
          icon="receipt-outline"
          title={t.groupDetail.emptyExpensesTitle}
          subtitle={t.groupDetail.emptyExpensesSubtitle}
          actionTitle={t.groupDetail.addExpense}
          onAction={() => router.push(`/group/${group.id}/expense/add`)}
        />
      ) : (
        <View style={{ gap: AppSpacing.sm }}>
          {expenses.map((bundle) => {
            const e = bundle.expense;
            const catMeta = EXPENSE_CATEGORY_META[e.category];
            const mySplit = myMember
              ? bundle.splits.find((s) => s.memberId === myMember.id)?.owedMinor ?? 0
              : 0;
            const paidLabel =
              bundle.payers.length > 1
                ? t.groupDetail.multiplePayers
                : `${t.groupDetail.paidBy} ${memberName(e.paidByMemberId)}`;

            return (
              <Card
                key={e.id}
                palette={palette}
                onPress={() => router.push(`/group/${group.id}/expense/${e.id}`)}>
                <View style={styles.expenseRow}>
                  <View
                    style={[
                      styles.catCircle,
                      {
                        backgroundColor:
                          palette.mode === 'dark' ? catMeta.bgDark : catMeta.bgLight,
                      },
                    ]}>
                    <Ionicons
                      name={catMeta.icon as keyof typeof Ionicons.glyphMap}
                      size={20}
                      color={catMeta.color}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: palette.text, fontWeight: '700', fontSize: 15 }}>
                      {e.description}
                    </Text>
                    <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 2 }}>
                      {e.expenseDate} · {paidLabel}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text
                      style={{
                        color: palette.text,
                        fontWeight: '800',
                        fontSize: 15,
                        fontVariant: ['tabular-nums'],
                      }}>
                      {formatMoney(e.amountMinor, e.currency)}
                    </Text>
                    <Text style={{ color: palette.textSecondary, fontSize: 11, marginTop: 2 }}>
                      {mySplit > 0
                        ? `${t.groupDetail.yourShare} ${formatMoney(mySplit, e.currency)}`
                        : t.groupDetail.notInvolved}
                    </Text>
                  </View>
                </View>
              </Card>
            );
          })}
        </View>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  heroLabel: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
    fontWeight: '600',
  },
  heroAmount: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '800',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  heroNetBar: {
    marginTop: AppSpacing.md,
    paddingTop: AppSpacing.sm,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.2)',
  },
  heroNetText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  quickActionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: AppSpacing.sm,
  },
  quickActionBtn: {
    flexGrow: 1,
    minWidth: '18%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: AppRadius.md,
    borderWidth: 1,
    gap: 4,
  },
  quickActionText: {
    fontSize: 11,
    fontWeight: '600',
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
  },
  expenseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
  },
  catCircle: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

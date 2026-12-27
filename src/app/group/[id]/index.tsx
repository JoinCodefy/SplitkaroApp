import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SyncStatusPill } from '@/components/SyncStatusPill';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  FloatingActionPill,
  GradientHeroCard,
  ScalePressable,
  ScreenContainer,
  SegmentedControl,
  useResponsiveLayout,
} from '@/components/ui/Primitives';
import { EXPENSE_CATEGORY_META } from '@/domain/categories';
import { formatMoney } from '@/domain/money';
import { calculateGroupBalances } from '@/domain/settlement';
import type { ExpenseBundle, GroupSnapshot } from '@/domain/types';
import { useApp } from '@/state/AppContext';
import { AppRadius, AppSpacing } from '@/theme/tokens';

function formatFriendlyDateLabel(isoDate: string): string {
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  if (isoDate === today) return 'Today';
  if (isoDate === yesterday) return 'Yesterday';
  return new Date(`${isoDate}T00:00:00`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default function GroupDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const navigation = useNavigation();
  const { repo, palette, t, identity, subscribeDataChanges, syncNow } = useApp();
  const { isTiny } = useResponsiveLayout();
  const [snapshot, setSnapshot] = useState<GroupSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'expenses' | 'balances'>('expenses');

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

  useEffect(() => {
    return subscribeDataChanges(() => {
      void loadSnapshot();
    });
  }, [subscribeDataChanges, loadSnapshot]);

  useLayoutEffect(() => {
    if (snapshot?.group.name) {
      navigation.setOptions({
        title: snapshot.group.name,
        headerRight: () => <SyncStatusPill compact />,
      });
    }
  }, [navigation, snapshot?.group.name]);

  const groupedExpenses = useMemo(() => {
    if (!snapshot) return [];
    const map = new Map<string, ExpenseBundle[]>();
    for (const bundle of snapshot.expenses) {
      const dateKey = bundle.expense.expenseDate;
      const list = map.get(dateKey) ?? [];
      list.push(bundle);
      map.set(dateKey, list);
    }
    return Array.from(map.entries());
  }, [snapshot]);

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

  if (snapshot.group.deletedAt) {
    return (
      <ScreenContainer palette={palette}>
        <EmptyState
          palette={palette}
          icon="trash-outline"
          title={t.groupSettings.deletedNoticeTitle}
          subtitle={t.groupSettings.deletedNoticeSubtitle}
          actionTitle={t.common.back}
          onAction={() => router.replace('/(tabs)')}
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

  const maxAbsBalance = Math.max(
    1,
    ...report.memberBalances.map((b) => Math.abs(b.netBalanceMinor)),
  );

  const memberName = (memberId: string) =>
    members.find((m) => m.id === memberId)?.displayName ?? 'Member';

  const isFamilyGroup = group.type === 'family';
  const quickActions: {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    route: string;
  }[] = [
    { label: t.groupDetail.settleUp, icon: 'swap-horizontal-outline', route: `/group/${group.id}/settle` },
    { label: t.groupDetail.inviteQr, icon: 'qr-code-outline', route: `/group/${group.id}/invite` },
    {
      label: isFamilyGroup ? t.groupDetail.families : t.groupDetail.members,
      icon: 'people-outline',
      route: `/group/${group.id}/members`,
    },
    { label: t.groupDetail.activity, icon: 'time-outline', route: `/group/${group.id}/activity` },
    { label: t.groupDetail.settings, icon: 'settings-outline', route: `/group/${group.id}/settings` },
  ];

  return (
    <ScreenContainer
      palette={palette}
      onRefresh={async () => {
        await syncNow();
        await loadSnapshot();
      }}
      floatingAction={
        <FloatingActionPill
          palette={palette}
          title={t.groupDetail.addExpense}
          icon="add"
          onPress={() => router.push(`/group/${group.id}/expense/add`)}
        />
      }>
      <GradientHeroCard palette={palette} style={{ marginBottom: AppSpacing.md }}>
        <View style={styles.heroTopRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.heroLabel}>{t.groupDetail.totalSpend}</Text>
            <Text
              style={[styles.heroAmount, isTiny ? { fontSize: 27 } : null]}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              numberOfLines={1}>
              {formatMoney(report.totalGroupExpensesMinor, group.currency, {
                omitZeroDecimals: true,
              })}
            </Text>
          </View>
          <Badge
            label={`${t.groupTypes[group.type]} · ${group.currency}`}
            color="#FFFFFF"
            backgroundColor="rgba(255,255,255,0.18)"
          />
        </View>

        <View style={styles.heroNetBar}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.heroNetLabel}>{t.home.netBalance}</Text>
            <Text style={styles.heroNetText} numberOfLines={2}>
              {myBalance > 0
                ? `${t.home.youAreOwed} ${formatMoney(myBalance, group.currency)}`
                : myBalance < 0
                  ? `${t.home.youOwe} ${formatMoney(Math.abs(myBalance), group.currency)}`
                  : `✓ ${t.common.settledUp}`}
            </Text>
          </View>
          <ScalePressable
            onPress={() => router.push(`/group/${group.id}/settle`)}
            style={styles.heroSettleBtn}>
            <Ionicons name="swap-horizontal" size={16} color="#065F46" />
            <Text style={styles.heroSettleText}>{t.groupDetail.settleUp}</Text>
          </ScalePressable>
        </View>
      </GradientHeroCard>

      <View style={styles.quickActionsWrap}>
        {quickActions.map((act) => (
          <ScalePressable
            key={act.route}
            onPress={() => router.push(act.route as never)}
            style={[
              styles.quickActionPill,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}>
            <Ionicons name={act.icon} size={15} color={palette.primary} />
            <Text style={[styles.quickActionText, { color: palette.text }]} numberOfLines={1}>
              {act.label}
            </Text>
          </ScalePressable>
        ))}
      </View>

      <View style={{ marginBottom: AppSpacing.md }}>
        <SegmentedControl
          palette={palette}
          value={activeTab}
          onChange={setActiveTab}
          options={[
            { id: 'expenses', label: `${t.groupDetail.expenses} (${expenses.length})` },
            {
              id: 'balances',
              label: `${isFamilyGroup ? t.groupDetail.familyBalances : t.groupDetail.memberBalances} (${members.length})`,
            },
          ]}
        />
      </View>

      {activeTab === 'balances' ? (
        <View style={{ gap: AppSpacing.sm }}>
          {report.memberBalances.map((b) => {
            const isPositive = b.netBalanceMinor > 0;
            const isNegative = b.netBalanceMinor < 0;
            const color = isPositive
              ? palette.positive
              : isNegative
                ? palette.negative
                : palette.textMuted;
            const barPercent = Math.round((Math.abs(b.netBalanceMinor) / maxAbsBalance) * 100);

            const memberObj = members.find((m) => m.id === b.memberId);
            return (
              <Card key={b.memberId} palette={palette}>
                <View style={styles.balanceRow}>
                  <Avatar
                    name={b.displayName}
                    palette={palette}
                    size={42}
                    highlighted={b.memberId === myMember?.id}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ color: palette.text, fontWeight: '700', fontSize: 15 }}>
                      {b.displayName}
                      {isFamilyGroup && memberObj
                        ? ` (${memberObj.memberCount} ${t.createGroup.membersCountLabel})`
                        : ''}
                      {b.memberId === myMember?.id ? ` (${t.common.you})` : ''}
                    </Text>
                    <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 2 }}>
                      Paid {formatMoney(b.totalPaidMinor, group.currency)} · Share{' '}
                      {formatMoney(b.totalShareMinor, group.currency)}
                    </Text>
                    <View
                      style={[
                        styles.progressTrack,
                        { backgroundColor: palette.surfaceMuted },
                      ]}>
                      <View
                        style={[
                          styles.progressFill,
                          {
                            width: `${b.netBalanceMinor === 0 ? 0 : Math.max(8, barPercent)}%`,
                            backgroundColor: color,
                          },
                        ]}
                      />
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
                    <Text
                      style={{
                        color,
                        fontWeight: '800',
                        fontSize: 15,
                        fontVariant: ['tabular-nums'],
                      }}>
                      {isPositive
                        ? `+${formatMoney(b.netBalanceMinor, group.currency)}`
                        : isNegative
                          ? formatMoney(b.netBalanceMinor, group.currency)
                          : t.common.settledUp}
                    </Text>
                    {b.netBalanceMinor !== 0 ? (
                      <Text style={{ color, fontSize: 11, fontWeight: '700' }}>
                        {isPositive ? t.groupDetail.getsBack : t.groupDetail.owes}
                      </Text>
                    ) : null}
                    {b.netBalanceMinor !== 0 ? (
                      <ScalePressable
                        onPress={() => router.push(`/group/${group.id}/settle`)}
                        style={[
                          styles.miniSettleChip,
                          { backgroundColor: palette.primarySoft },
                        ]}>
                        <Text style={{ color: palette.primary, fontSize: 11, fontWeight: '700' }}>
                          {t.groupDetail.settleUp}
                        </Text>
                      </ScalePressable>
                    ) : null}
                  </View>
                </View>
              </Card>
            );
          })}

          {report.suggestedSettlements.length > 0 ? (
            <Button
              palette={palette}
              title={`${t.groupDetail.settleUp} (${report.suggestedSettlements.length})`}
              icon="checkmark-done-outline"
              onPress={() => router.push(`/group/${group.id}/settle`)}
              style={{ marginTop: AppSpacing.sm }}
            />
          ) : null}
        </View>
      ) : expenses.length === 0 ? (
        <EmptyState
          palette={palette}
          icon="receipt-outline"
          title={t.groupDetail.emptyExpensesTitle}
          subtitle={t.groupDetail.emptyExpensesSubtitle}
          actionTitle={t.groupDetail.addExpense}
          onAction={() => router.push(`/group/${group.id}/expense/add`)}
        />
      ) : (
        <View style={{ gap: AppSpacing.md }}>
          {groupedExpenses.map(([dateKey, items]) => (
            <View key={dateKey} style={{ gap: AppSpacing.sm }}>
              <Text style={[styles.dateSectionHeader, { color: palette.textMuted }]}>
                {formatFriendlyDateLabel(dateKey)}
              </Text>
              {items.map((bundle) => {
                const e = bundle.expense;
                const catMeta = EXPENSE_CATEGORY_META[e.category];
                const mySplit = myMember
                  ? bundle.splits.find((s) => s.memberId === myMember.id)?.owedMinor ?? 0
                  : 0;
                const myPaid = myMember
                  ? bundle.payers.find((p) => p.memberId === myMember.id)?.amountMinor ?? 0
                  : 0;
                const myNetOnExpense = myPaid - mySplit;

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
                          size={21}
                          color={catMeta.color}
                        />
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text
                          style={{ color: palette.text, fontWeight: '700', fontSize: 15 }}
                          numberOfLines={2}>
                          {e.description}
                        </Text>
                        <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 2 }}>
                          {paidLabel} · {t.splitMethods[e.splitMethod]}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', flexShrink: 0 }}>
                        <Text
                          style={{
                            color: palette.text,
                            fontWeight: '800',
                            fontSize: 16,
                            fontVariant: ['tabular-nums'],
                          }}>
                          {formatMoney(e.amountMinor, e.currency, { omitZeroDecimals: true })}
                        </Text>
                        <Text
                          style={{
                            color:
                              myNetOnExpense > 0
                                ? palette.positive
                                : myNetOnExpense < 0
                                  ? palette.negative
                                  : palette.textMuted,
                            fontSize: 11,
                            fontWeight: '700',
                            marginTop: 3,
                          }}>
                          {myNetOnExpense > 0
                            ? `${t.groupDetail.getsBack} ${formatMoney(myNetOnExpense, e.currency, { omitZeroDecimals: true })}`
                            : myNetOnExpense < 0
                              ? `${t.groupDetail.owes} ${formatMoney(Math.abs(myNetOnExpense), e.currency, { omitZeroDecimals: true })}`
                              : mySplit === 0
                                ? t.groupDetail.notInvolved
                                : t.common.settledUp}
                        </Text>
                      </View>
                    </View>
                  </Card>
                );
              })}
            </View>
          ))}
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
    flexWrap: 'wrap',
    gap: 8,
  },
  heroLabel: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  heroAmount: {
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: '800',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  heroNetBar: {
    marginTop: AppSpacing.md,
    paddingTop: AppSpacing.md,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.2)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  heroNetLabel: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 11,
    fontWeight: '600',
  },
  heroNetText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    marginTop: 1,
  },
  heroSettleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: AppRadius.full,
    flexShrink: 0,
  },
  heroSettleText: {
    color: '#065F46',
    fontSize: 12,
    fontWeight: '800',
  },
  quickActionsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: AppSpacing.md,
  },
  quickActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: AppRadius.full,
    borderWidth: 1,
  },
  quickActionText: {
    fontSize: 13,
    fontWeight: '700',
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 6,
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  miniSettleChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: AppRadius.full,
  },
  dateSectionHeader: {
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 4,
  },
  expenseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
  },
  catCircle: {
    width: 46,
    height: 46,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SyncStatusPill } from '@/components/SyncStatusPill';
import {
  Avatar,
  AvatarStack,
  Badge,
  Card,
  EmptyState,
  FloatingActionPill,
  GradientHeroCard,
  ScalePressable,
  ScreenContainer,
  SectionHeader,
  useResponsiveLayout,
} from '@/components/ui/Primitives';
import { GROUP_TYPE_META } from '@/domain/categories';
import { formatMoney } from '@/domain/money';
import type { CurrencyCode } from '@/domain/types';
import { useApp } from '@/state/AppContext';
import { AppRadius, AppSpacing } from '@/theme/tokens';

export default function HomeDashboardScreen() {
  const router = useRouter();
  const {
    palette,
    t,
    groups,
    preferences,
    syncState,
    syncNow,
    clearConflicts,
    setLanguage,
    showToast,
  } = useApp();
  const { width, isTiny } = useResponsiveLayout();
  const [searchQuery, setSearchQuery] = useState('');
  const showTwoColQuickGrid = width < 520;

  const { netByCurrency, owedToMePrimary, iOwePrimary, primaryCurrency } = useMemo(() => {
    const totals = new Map<CurrencyCode, number>();
    let owedToMe = 0;
    let iOwe = 0;
    const primaryCur: CurrencyCode = groups[0]?.group.currency ?? 'INR';

    for (const item of groups) {
      const cur = totals.get(item.group.currency) ?? 0;
      totals.set(item.group.currency, cur + item.myNetBalanceMinor);

      if (item.group.currency === primaryCur) {
        if (item.myNetBalanceMinor > 0) owedToMe += item.myNetBalanceMinor;
        if (item.myNetBalanceMinor < 0) iOwe += Math.abs(item.myNetBalanceMinor);
      }
    }
    return {
      netByCurrency: Array.from(totals.entries()),
      owedToMePrimary: owedToMe,
      iOwePrimary: iOwe,
      primaryCurrency: primaryCur,
    };
  }, [groups]);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter(
      (g) =>
        g.group.name.toLowerCase().includes(q) ||
        g.members.some((m) => m.displayName.toLowerCase().includes(q)),
    );
  }, [groups, searchQuery]);

  const totalPending = syncState.pendingCount + syncState.failedCount;
  const displayGreeting = preferences.displayName.trim()
    ? `${preferences.language === 'hi' ? 'नमस्ते' : 'Hey'}, ${preferences.displayName.trim()}`
    : t.home.title;

  const handleQuickExpense = () => {
    if (groups.length === 0) {
      router.push('/group/create');
      return;
    }
    router.push(`/group/${groups[0].group.id}/expense/add`);
  };

  const quickActions: {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    color: string;
    bg: string;
    onPress: () => void;
  }[] = [
    {
      label: t.home.createGroup,
      icon: 'add-circle',
      color: '#059669',
      bg: palette.mode === 'dark' ? '#064E3B' : '#DCFCE7',
      onPress: () => router.push('/group/create'),
    },
    {
      label: t.groupDetail.addExpense,
      icon: 'flash',
      color: '#D97706',
      bg: palette.mode === 'dark' ? '#451A03' : '#FEF3C7',
      onPress: handleQuickExpense,
    },
    {
      label: t.home.joinGroup,
      icon: 'qr-code',
      color: '#0284C7',
      bg: palette.mode === 'dark' ? '#0C4A6E' : '#E0F2FE',
      onPress: () => router.push('/join'),
    },
    {
      label: t.backup.title.split(' ')[0],
      icon: 'shield-checkmark',
      color: '#7C3AED',
      bg: palette.mode === 'dark' ? '#2E1065' : '#EDE9FE',
      onPress: () => router.push('/backup'),
    },
  ];

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: palette.background }}>
      <ScreenContainer
        palette={palette}
        inTab
        onRefresh={syncNow}
        floatingAction={
          groups.length > 0 ? (
            <FloatingActionPill
              palette={palette}
              title={t.groupDetail.addExpense}
              icon="add"
              onPress={handleQuickExpense}
            />
          ) : undefined
        }>
        <View style={styles.topHeader}>
          <View style={styles.brandRow}>
            <Avatar
              name={preferences.displayName || 'SplitKaro'}
              palette={palette}
              size={isTiny ? 38 : 42}
              highlighted
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                style={[styles.brandTitle, { color: palette.text, fontSize: isTiny ? 19 : 22 }]}
                numberOfLines={1}>
                {displayGreeting}
              </Text>
              <Text
                style={[styles.brandSubtitle, { color: palette.textSecondary }]}
                numberOfLines={1}>
                {t.tagline}
              </Text>
            </View>
          </View>
          <View style={styles.headerRight}>
            <ScalePressable
              onPress={() => {
                const next = preferences.language === 'en' ? 'hi' : 'en';
                void setLanguage(next);
                showToast(next === 'hi' ? 'भाषा: हिन्दी' : 'Language: English');
              }}
              style={[
                styles.langChip,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}>
              <Text style={{ color: palette.text, fontWeight: '800', fontSize: 12 }}>
                {preferences.language === 'en' ? 'हिंदी' : 'EN'}
              </Text>
            </ScalePressable>
            <SyncStatusPill compact />
          </View>
        </View>

        {!preferences.displayName ? (
          <Card
            palette={palette}
            onPress={() => router.push('/(tabs)/settings')}
            style={{
              backgroundColor: palette.primarySoft,
              borderColor: palette.primary,
              marginBottom: AppSpacing.md,
              paddingVertical: AppSpacing.md,
            }}>
            <View style={styles.bannerRow}>
              <Ionicons name="sparkles" size={18} color={palette.primary} />
              <Text style={{ flex: 1, color: palette.text, fontWeight: '600', fontSize: 13 }}>
                {t.home.setDisplayNameBanner}
              </Text>
              <Badge
                label={t.home.setNameCta}
                color={palette.primaryText}
                backgroundColor={palette.primary}
              />
            </View>
          </Card>
        ) : null}

        {syncState.conflicts.length > 0 ? (
          <Card
            palette={palette}
            style={{
              backgroundColor: palette.warningSoft,
              borderColor: palette.warning,
              marginBottom: AppSpacing.md,
            }}>
            <View style={styles.bannerRow}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: palette.warning, fontWeight: '700', fontSize: 13 }}>
                  {syncState.conflicts[0].summary}
                </Text>
              </View>
              <Pressable onPress={() => void clearConflicts()} hitSlop={8}>
                <Ionicons name="close" size={18} color={palette.warning} />
              </Pressable>
            </View>
          </Card>
        ) : null}

        <GradientHeroCard palette={palette} style={{ marginBottom: AppSpacing.lg }}>
          <View style={styles.heroHeaderRow}>
            <Text style={styles.heroLabel}>{t.home.netBalance}</Text>
            <View style={styles.liveDotBadge}>
              <View
                style={[
                  styles.liveDot,
                  { backgroundColor: syncState.isOnline ? '#6EE7B7' : '#FCD34D' },
                ]}
              />
              <Text style={styles.liveDotText}>
                {syncState.isOnline ? t.common.online : t.common.offline}
              </Text>
            </View>
          </View>

          {netByCurrency.length === 0 ? (
            <Text
              style={[styles.heroAmount, isTiny ? { fontSize: 28 } : null]}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              numberOfLines={1}>
              {formatMoney(0, 'INR')}
            </Text>
          ) : (
            <View style={{ gap: 6 }}>
              {netByCurrency.map(([currency, amount]) => (
                <View key={currency} style={styles.heroCurrencyRow}>
                  <Text
                    style={[
                      styles.heroAmount,
                      isTiny ? { fontSize: 28 } : null,
                      { flexShrink: 1 },
                    ]}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                    numberOfLines={1}>
                    {amount > 0 ? '+' : amount < 0 ? '-' : ''}
                    {formatMoney(Math.abs(amount), currency)}
                  </Text>
                  <View style={styles.heroPillBadge}>
                    <Text style={styles.heroPillText}>
                      {amount > 0
                        ? t.home.youAreOwed
                        : amount < 0
                          ? t.home.youOwe
                          : t.common.settledUp}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          )}

          {groups.length > 0 ? (
            <View style={styles.heroSplitGrid}>
              <View style={styles.heroStatTile}>
                <Text style={styles.heroStatLabel} numberOfLines={1}>
                  {t.home.youAreOwed}
                </Text>
                <Text
                  style={styles.heroStatValue}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                  numberOfLines={1}>
                  +{formatMoney(owedToMePrimary, primaryCurrency)}
                </Text>
              </View>
              <View style={styles.heroStatTile}>
                <Text style={styles.heroStatLabel} numberOfLines={1}>
                  {t.home.youOwe}
                </Text>
                <Text
                  style={styles.heroStatValue}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                  numberOfLines={1}>
                  -{formatMoney(iOwePrimary, primaryCurrency)}
                </Text>
              </View>
            </View>
          ) : null}

          <View style={styles.heroMetaRow}>
            <Text style={styles.heroMetaText}>
              {syncState.lastSyncedAt
                ? `${t.home.lastSynced}: ${new Date(syncState.lastSyncedAt).toLocaleTimeString()}`
                : t.home.neverSynced}
            </Text>
            {totalPending > 0 ? (
              <Text style={styles.heroMetaText}>
                · {totalPending} {t.home.syncPendingCount}
              </Text>
            ) : null}
          </View>
        </GradientHeroCard>

        <View style={styles.quickGrid}>
          {quickActions.map((act) => (
            <ScalePressable
              key={act.label}
              onPress={act.onPress}
              style={[
                styles.quickTile,
                showTwoColQuickGrid ? styles.quickTileTwoCol : styles.quickTileFourCol,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}>
              <View style={[styles.quickIconCircle, { backgroundColor: act.bg }]}>
                <Ionicons name={act.icon} size={20} color={act.color} />
              </View>
              <Text
                style={[styles.quickTileLabel, { color: palette.text }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.82}>
                {act.label}
              </Text>
            </ScalePressable>
          ))}
        </View>

        {groups.length > 0 ? (
          <View
            style={[
              styles.searchBox,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}>
            <Ionicons name="search-outline" size={18} color={palette.textMuted} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={t.home.searchGroups}
              placeholderTextColor={palette.textMuted}
              style={[styles.searchInput, { color: palette.text }]}
            />
            {searchQuery.length > 0 ? (
              <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
                <Ionicons name="close-circle" size={18} color={palette.textMuted} />
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <SectionHeader
          title={t.home.yourGroups}
          actionLabel={groups.length > 0 ? `+ ${t.home.createGroup}` : undefined}
          onAction={groups.length > 0 ? () => router.push('/group/create') : undefined}
          palette={palette}
        />

        {filteredGroups.length === 0 ? (
          <EmptyState
            palette={palette}
            icon="sparkles-outline"
            title={t.home.emptyTitle}
            subtitle={t.home.emptySubtitle}
            actionTitle={t.home.createGroup}
            onAction={() => router.push('/group/create')}
          />
        ) : (
          <View style={{ gap: AppSpacing.md }}>
            {filteredGroups.map((item) => {
              const typeMeta = GROUP_TYPE_META[item.group.type];
              const net = item.myNetBalanceMinor;
              const isPos = net > 0;
              const isNeg = net < 0;
              const statusColor = isPos
                ? palette.positive
                : isNeg
                  ? palette.negative
                  : palette.textMuted;
              const statusBg = isPos
                ? palette.positiveSoft
                : isNeg
                  ? palette.negativeSoft
                  : palette.surfaceMuted;

              return (
                <Card
                  key={item.group.id}
                  palette={palette}
                  accessibilityLabel={item.group.name}
                  onPress={() => router.push(`/group/${item.group.id}`)}>
                  <View style={styles.groupTopRow}>
                    <View
                      style={[
                        styles.groupIcon,
                        {
                          backgroundColor:
                            palette.mode === 'dark' ? typeMeta.bgDark : typeMeta.bgLight,
                        },
                      ]}>
                      <Ionicons
                        name={typeMeta.icon as keyof typeof Ionicons.glyphMap}
                        size={23}
                        color={typeMeta.color}
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={styles.groupTitleLine}>
                        <Text style={[styles.groupName, { color: palette.text }]} numberOfLines={1}>
                          {item.group.name}
                        </Text>
                        <Badge
                          label={item.group.currency}
                          color={palette.textSecondary}
                          backgroundColor={palette.surfaceMuted}
                        />
                      </View>
                      <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 2 }}>
                        {t.groupTypes[item.group.type]} · {item.expenseCount}{' '}
                        {t.home.expensesCount} · Total{' '}
                        {formatMoney(
                          item.balanceReport.totalGroupExpensesMinor,
                          item.group.currency,
                          { omitZeroDecimals: true },
                        )}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.groupFooter, { borderTopColor: palette.border }]}>
                    <View style={styles.membersStackRow}>
                      <AvatarStack
                        names={item.members.map((m) => m.displayName)}
                        palette={palette}
                        size={26}
                      />
                      <Text style={{ color: palette.textMuted, fontSize: 12, fontWeight: '600' }}>
                        {item.members.length} {t.home.membersCount}
                      </Text>
                    </View>
                    <View style={[styles.netPill, { backgroundColor: statusBg }]}>
                      <Text style={[styles.netPillText, { color: statusColor }]}>
                        {isPos
                          ? `+${formatMoney(net, item.group.currency, { omitZeroDecimals: true })}`
                          : isNeg
                            ? `-${formatMoney(Math.abs(net), item.group.currency, { omitZeroDecimals: true })}`
                            : `✓ ${t.common.settledUp}`}
                      </Text>
                    </View>
                  </View>
                </Card>
              );
            })}
          </View>
        )}
      </ScreenContainer>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: AppSpacing.md,
    gap: AppSpacing.sm,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    flex: 1,
    minWidth: 0,
  },
  brandTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  brandSubtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  langChip: {
    borderWidth: 1,
    borderRadius: AppRadius.full,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  bannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: AppSpacing.sm,
  },
  heroHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  heroLabel: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  liveDotBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: AppRadius.full,
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  liveDotText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  heroCurrencyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  heroAmount: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
  },
  heroPillBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: AppRadius.full,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  heroPillText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  heroSplitGrid: {
    flexDirection: 'row',
    gap: AppSpacing.sm,
    marginTop: AppSpacing.md,
  },
  heroStatTile: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: AppRadius.md,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: 10,
  },
  heroStatLabel: {
    color: 'rgba(255,255,255,0.78)',
    fontSize: 11,
    fontWeight: '600',
  },
  heroStatValue: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  heroMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: AppSpacing.md,
  },
  heroMetaText: {
    color: 'rgba(255,255,255,0.78)',
    fontSize: 11,
    fontWeight: '500',
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: AppSpacing.sm,
    marginBottom: AppSpacing.md,
  },
  quickTile: {
    borderWidth: 1,
    borderRadius: AppRadius.lg,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 6,
  },
  quickTileTwoCol: {
    flexBasis: '46%',
    flexGrow: 1,
  },
  quickTileFourCol: {
    flexBasis: '23%',
    flexGrow: 1,
  },
  quickIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTileLabel: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: AppRadius.md,
    paddingHorizontal: AppSpacing.md,
    height: 46,
    gap: 8,
    marginBottom: AppSpacing.xs,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 16,
  },
  groupTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
  },
  groupIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  groupName: {
    fontSize: 17,
    fontWeight: '800',
    flex: 1,
  },
  groupFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: AppSpacing.md,
    paddingTop: AppSpacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  membersStackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  netPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: AppRadius.full,
  },
  netPillText: {
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});

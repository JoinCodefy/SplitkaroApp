import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SyncStatusPill } from '@/components/SyncStatusPill';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ScreenContainer,
  SectionHeader,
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
    clearConflicts,
    setLanguage,
  } = useApp();
  const [searchQuery, setSearchQuery] = useState('');

  const netByCurrency = useMemo(() => {
    const totals = new Map<CurrencyCode, number>();
    for (const item of groups) {
      const cur = totals.get(item.group.currency) ?? 0;
      totals.set(item.group.currency, cur + item.myNetBalanceMinor);
    }
    return Array.from(totals.entries());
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

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: palette.background }}>
      <ScreenContainer palette={palette}>
        <View style={styles.topHeader}>
          <View>
            <Text style={[styles.brandTitle, { color: palette.text }]}>{t.home.title}</Text>
            <Text style={[styles.brandSubtitle, { color: palette.textSecondary }]}>
              {preferences.displayName
                ? `${preferences.displayName} · ${t.common.guest}`
                : t.tagline}
            </Text>
          </View>
          <View style={styles.headerRight}>
            <Pressable
              onPress={() => void setLanguage(preferences.language === 'en' ? 'hi' : 'en')}
              style={[
                styles.langChip,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}>
              <Text style={{ color: palette.text, fontWeight: '700', fontSize: 12 }}>
                {preferences.language === 'en' ? 'हिंदी' : 'EN'}
              </Text>
            </Pressable>
            <SyncStatusPill />
          </View>
        </View>

        {!preferences.displayName ? (
          <Card
            palette={palette}
            style={{
              backgroundColor: palette.primarySoft,
              borderColor: palette.primary,
              marginBottom: AppSpacing.md,
            }}>
            <View style={styles.bannerRow}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: palette.text, fontWeight: '600', fontSize: 13 }}>
                  {t.home.setDisplayNameBanner}
                </Text>
              </View>
              <Button
                palette={palette}
                title={t.home.setNameCta}
                onPress={() => router.push('/(tabs)/settings')}
                style={{ minHeight: 36, paddingHorizontal: 12 }}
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

        <Card
          palette={palette}
          style={{
            backgroundColor: palette.primary,
            borderColor: palette.primaryDark,
            marginBottom: AppSpacing.md,
          }}>
          <Text style={styles.heroLabel}>{t.home.netBalance}</Text>
          {netByCurrency.length === 0 ? (
            <Text style={styles.heroAmount}>{formatMoney(0, 'INR')}</Text>
          ) : (
            <View style={{ gap: 4 }}>
              {netByCurrency.map(([currency, amount]) => (
                <View key={currency} style={styles.heroCurrencyRow}>
                  <Text style={styles.heroAmount}>
                    {formatMoney(Math.abs(amount), currency)}
                  </Text>
                  <Badge
                    label={
                      amount > 0
                        ? t.home.youAreOwed
                        : amount < 0
                          ? t.home.youOwe
                          : t.common.settledUp
                    }
                    color={amount < 0 ? '#FEE2E2' : '#ECFDF5'}
                    backgroundColor="rgba(0,0,0,0.22)"
                  />
                </View>
              ))}
            </View>
          )}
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
        </Card>

        <View style={styles.actionRow}>
          <Button
            palette={palette}
            title={t.home.createGroup}
            icon="add-circle-outline"
            onPress={() => router.push('/group/create')}
            style={{ flex: 1 }}
          />
          <Button
            palette={palette}
            title={t.home.joinGroup}
            icon="qr-code-outline"
            variant="secondary"
            onPress={() => router.push('/join')}
            style={{ flex: 1 }}
          />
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
          </View>
        ) : null}

        <SectionHeader
          title={t.home.yourGroups}
          actionLabel={groups.length > 0 ? t.backup.title : undefined}
          onAction={groups.length > 0 ? () => router.push('/backup') : undefined}
          palette={palette}
        />

        {filteredGroups.length === 0 ? (
          <EmptyState
            palette={palette}
            icon="people-outline"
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
              const statusColor =
                net > 0 ? palette.positive : net < 0 ? palette.negative : palette.textMuted;
              const statusLabel =
                net > 0
                  ? `${t.home.youAreOwed} ${formatMoney(net, item.group.currency)}`
                  : net < 0
                    ? `${t.home.youOwe} ${formatMoney(Math.abs(net), item.group.currency)}`
                    : t.common.settledUp;

              return (
                <Card
                  key={item.group.id}
                  palette={palette}
                  accessibilityLabel={item.group.name}
                  onPress={() => router.push(`/group/${item.group.id}`)}>
                  <View style={styles.groupRow}>
                    <View
                      style={[
                        styles.groupIcon,
                        { backgroundColor: palette.primarySoft },
                      ]}>
                      <Ionicons
                        name={typeMeta.icon as keyof typeof Ionicons.glyphMap}
                        size={22}
                        color={palette.primary}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={styles.groupTitleRow}>
                        <Text style={[styles.groupName, { color: palette.text }]}>
                          {item.group.name}
                        </Text>
                        <Badge
                          label={item.group.currency}
                          color={palette.textSecondary}
                          backgroundColor={palette.surfaceMuted}
                        />
                      </View>
                      <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 2 }}>
                        {t.groupTypes[item.group.type]} · {item.members.length} {t.home.membersCount} ·{' '}
                        {item.expenseCount} {t.home.expensesCount}
                      </Text>
                      <Text
                        style={{
                          color: statusColor,
                          fontSize: 14,
                          fontWeight: '700',
                          marginTop: 6,
                        }}>
                        {statusLabel}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={palette.textMuted} />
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
  brandTitle: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  brandSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  langChip: {
    borderWidth: 1,
    borderRadius: AppRadius.full,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  bannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
  },
  heroLabel: {
    color: 'rgba(255,255,255,0.86)',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 4,
  },
  heroCurrencyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  heroAmount: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  heroMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 10,
  },
  heroMetaText: {
    color: 'rgba(255,255,255,0.82)',
    fontSize: 11,
    fontWeight: '500',
  },
  actionRow: {
    flexDirection: 'row',
    gap: AppSpacing.md,
    marginBottom: AppSpacing.md,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: AppRadius.md,
    paddingHorizontal: AppSpacing.md,
    height: 44,
    gap: 8,
    marginBottom: AppSpacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
  },
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
  },
  groupIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  groupName: {
    fontSize: 16,
    fontWeight: '700',
    flex: 1,
  },
});

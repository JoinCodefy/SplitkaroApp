import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  InputField,
  ScalePressable,
  ScreenContainer,
  useResponsiveLayout,
} from '@/components/ui/Primitives';
import { formatMoney, minorToInputString, parseMoneyToMinor } from '@/domain/money';
import { calculateGroupBalances, type SuggestedSettlement } from '@/domain/settlement';
import type { GroupSnapshot, SettlementRecord } from '@/domain/types';
import { useApp } from '@/state/AppContext';
import { AppRadius, AppSpacing } from '@/theme/tokens';
import { generateUuid } from '@/utils/crypto';

export default function SettlementScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repo, palette, t, identity, subscribeDataChanges, syncNow, saveSettlement, deleteSettlement, showToast } = useApp();
  const { stackButtons } = useResponsiveLayout();

  const [snapshot, setSnapshot] = useState<GroupSnapshot | null>(null);
  const [fromMemberId, setFromMemberId] = useState('');
  const [toMemberId, setToMemberId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    if (!id) return;
    const snap = await repo.getGroupSnapshot(id);
    setSnapshot(snap);
    if (snap && snap.members.length >= 2) {
      setFromMemberId((prev) => prev || snap.members[0].id);
      setToMemberId((prev) => prev || snap.members[1].id);
    }
  }, [id, repo]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  useEffect(() => {
    return subscribeDataChanges(() => {
      void loadData();
    });
  }, [subscribeDataChanges, loadData]);

  if (!snapshot) {
    return (
      <ScreenContainer palette={palette}>
        <EmptyState palette={palette} icon="swap-horizontal-outline" title={t.common.loading} subtitle="" />
      </ScreenContainer>
    );
  }

  const { group, members, expenses, settlements } = snapshot;
  const report = calculateGroupBalances(group.currency, members, expenses, settlements);
  const memberName = (memberId: string) =>
    members.find((m) => m.id === memberId)?.displayName ?? 'Member';

  const handlePrefill = (s: SuggestedSettlement) => {
    setFromMemberId(s.fromMemberId);
    setToMemberId(s.toMemberId);
    setAmountInput(minorToInputString(s.amountMinor, group.currency));
    setError(null);
  };

  const handleQuickPaySuggestion = async (s: SuggestedSettlement) => {
    setSaving(true);
    setError(null);
    try {
      const now = new Date().toISOString();
      const record: SettlementRecord = {
        id: generateUuid(),
        groupId: group.id,
        fromMemberId: s.fromMemberId,
        toMemberId: s.toMemberId,
        amountMinor: s.amountMinor,
        currency: group.currency,
        settledAt: now,
        notes: 'Quick settle',
        createdByUserId: identity?.userId ?? generateUuid(),
        revision: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      await saveSettlement(record, true);
      showToast(`${s.fromDisplayName} → ${s.toDisplayName} settled!`);
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const handleRecord = async () => {
    setError(null);
    if (!fromMemberId || !toMemberId || fromMemberId === toMemberId) {
      setError('Select two different members.');
      return;
    }

    const parsed = parseMoneyToMinor(amountInput, group.currency);
    if (!parsed.ok || parsed.amountMinor <= 0) {
      setError('Enter a valid positive settlement amount.');
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      const record: SettlementRecord = {
        id: generateUuid(),
        groupId: group.id,
        fromMemberId,
        toMemberId,
        amountMinor: parsed.amountMinor,
        currency: group.currency,
        settledAt: now,
        notes: notes.trim(),
        createdByUserId: identity?.userId ?? generateUuid(),
        revision: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      await saveSettlement(record, true);
      setAmountInput('');
      setNotes('');
      showToast('Settlement recorded!');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSettlement = async (settlementId: string) => {
    setSaving(true);
    try {
      await deleteSettlement(settlementId, group.id);
      showToast('Settlement removed');
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenContainer
      palette={palette}
      onRefresh={async () => {
        await syncNow();
        await loadData();
      }}>
      <View style={{ gap: AppSpacing.md }}>
        <Card
          palette={palette}
          style={{
            backgroundColor: palette.primarySoft,
            borderColor: palette.primary,
            paddingVertical: AppSpacing.md,
          }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="shield-checkmark-outline" size={18} color={palette.primary} />
            <Text style={{ color: palette.primaryDark, fontSize: 12, fontWeight: '700', flex: 1 }}>
              {t.settlements.neverMutatesHint}
            </Text>
          </View>
        </Card>

        <Card palette={palette}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>
            {t.settlements.suggestedTitle}
          </Text>
          {report.suggestedSettlements.length === 0 ? (
            <View style={styles.settledCelebrate}>
              <View style={[styles.celebrateCircle, { backgroundColor: palette.positiveSoft }]}>
                <Ionicons name="checkmark-done" size={28} color={palette.positive} />
              </View>
              <Text style={{ color: palette.positive, fontWeight: '800', fontSize: 16 }}>
                {t.settlements.allSettled}
              </Text>
            </View>
          ) : (
            <View style={{ gap: AppSpacing.md }}>
              {report.suggestedSettlements.map((s, idx) => (
                <View
                  key={`${s.fromMemberId}-${s.toMemberId}-${idx}`}
                  style={[
                    styles.transferCard,
                    { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                  ]}>
                  <View style={styles.transferFlowRow}>
                    <View style={styles.transferParty}>
                      <Avatar name={s.fromDisplayName} palette={palette} size={36} />
                      <Text style={{ color: palette.text, fontWeight: '700', fontSize: 13 }} numberOfLines={1}>
                        {s.fromDisplayName}
                      </Text>
                      <Text style={{ color: palette.negative, fontSize: 11, fontWeight: '700' }}>
                        {t.groupDetail.owes}
                      </Text>
                    </View>

                    <View style={styles.transferArrowWrap}>
                      <Text style={{ color: palette.primary, fontWeight: '800', fontSize: 15 }}>
                        {formatMoney(s.amountMinor, s.currency, { omitZeroDecimals: true })}
                      </Text>
                      <Ionicons name="arrow-forward" size={16} color={palette.primary} />
                    </View>

                    <View style={[styles.transferParty, { alignItems: 'flex-end' }]}>
                      <Avatar name={s.toDisplayName} palette={palette} size={36} />
                      <Text style={{ color: palette.text, fontWeight: '700', fontSize: 13 }} numberOfLines={1}>
                        {s.toDisplayName}
                      </Text>
                      <Text style={{ color: palette.positive, fontSize: 11, fontWeight: '700' }}>
                        {t.groupDetail.getsBack}
                      </Text>
                    </View>
                  </View>

                  <View
                    style={[
                      styles.transferActions,
                      stackButtons ? { flexDirection: 'column' } : null,
                    ]}>
                    <Button
                      palette={palette}
                      title="Edit Amount"
                      variant="outline"
                      onPress={() => handlePrefill(s)}
                      style={stackButtons ? { minHeight: 42 } : { flex: 1, minHeight: 40 }}
                    />
                    <Button
                      palette={palette}
                      title={t.settlements.recordButton}
                      icon="checkmark-circle-outline"
                      loading={saving}
                      onPress={() => void handleQuickPaySuggestion(s)}
                      style={stackButtons ? { minHeight: 42 } : { flex: 1, minHeight: 40 }}
                    />
                  </View>
                </View>
              ))}
            </View>
          )}
        </Card>

        {members.length >= 2 ? (
          <Card palette={palette}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>
              {t.settlements.customSettlement}
            </Text>

            {error ? (
              <Text style={{ color: palette.negative, fontSize: 12, fontWeight: '600', marginBottom: 8 }}>
                {error}
              </Text>
            ) : null}

            <Text style={[styles.subLabel, { color: palette.textSecondary }]}>
              {t.settlements.fromLabel}
            </Text>
            <View style={styles.pillRow}>
              {members.map((m) => {
                const selected = fromMemberId === m.id;
                return (
                  <ScalePressable
                    key={m.id}
                    onPress={() => setFromMemberId(m.id)}
                    style={[
                      styles.pill,
                      {
                        backgroundColor: selected ? palette.primary : palette.surfaceMuted,
                        borderColor: selected ? palette.primary : palette.border,
                      },
                    ]}>
                    <Text
                      style={{
                        color: selected ? palette.primaryText : palette.text,
                        fontWeight: '700',
                        fontSize: 13,
                      }}>
                      {m.displayName}
                    </Text>
                  </ScalePressable>
                );
              })}
            </View>

            <Text
              style={[styles.subLabel, { color: palette.textSecondary, marginTop: AppSpacing.md }]}>
              {t.settlements.toLabel}
            </Text>
            <View style={styles.pillRow}>
              {members.map((m) => {
                const selected = toMemberId === m.id;
                return (
                  <ScalePressable
                    key={m.id}
                    onPress={() => setToMemberId(m.id)}
                    style={[
                      styles.pill,
                      {
                        backgroundColor: selected ? palette.primary : palette.surfaceMuted,
                        borderColor: selected ? palette.primary : palette.border,
                      },
                    ]}>
                    <Text
                      style={{
                        color: selected ? palette.primaryText : palette.text,
                        fontWeight: '700',
                        fontSize: 13,
                      }}>
                      {m.displayName}
                    </Text>
                  </ScalePressable>
                );
              })}
            </View>

            <View style={{ marginTop: AppSpacing.md }}>
              <InputField
                palette={palette}
                label={`${t.settlements.amountLabel} (${group.currency})`}
                placeholder="0.00"
                keyboardType="decimal-pad"
                value={amountInput}
                onChangeText={setAmountInput}
              />
              <InputField
                palette={palette}
                label={t.expenseForm.notes}
                placeholder={t.settlements.notesPlaceholder}
                value={notes}
                onChangeText={setNotes}
              />
            </View>

            <Button
              palette={palette}
              title={t.settlements.recordButton}
              icon="checkmark-done-outline"
              loading={saving}
              onPress={() => void handleRecord()}
            />
          </Card>
        ) : null}

        <Card palette={palette}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>
            {t.settlements.historyTitle}
          </Text>
          {settlements.length === 0 ? (
            <Text style={{ color: palette.textMuted, fontSize: 13 }}>{t.settlements.noHistory}</Text>
          ) : (
            <View style={{ gap: AppSpacing.sm }}>
              {settlements.map((st) => (
                <View
                  key={st.id}
                  style={[styles.historyRow, { borderBottomColor: palette.border }]}>
                  <Avatar name={memberName(st.fromMemberId)} palette={palette} size={34} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ color: palette.text, fontWeight: '700', fontSize: 14 }}>
                      {memberName(st.fromMemberId)} → {memberName(st.toMemberId)}
                    </Text>
                    <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                      {new Date(st.settledAt).toLocaleDateString()}
                      {st.notes ? ` · ${st.notes}` : ''}
                    </Text>
                  </View>
                  <Text style={{ color: palette.positive, fontWeight: '800', fontSize: 14 }}>
                    {formatMoney(st.amountMinor, st.currency)}
                  </Text>
                  <ScalePressable onPress={() => void handleDeleteSettlement(st.id)}>
                    <Ionicons name="trash-outline" size={18} color={palette.negative} />
                  </ScalePressable>
                </View>
              ))}
            </View>
          )}
        </Card>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginBottom: AppSpacing.sm,
  },
  subLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  settledCelebrate: {
    alignItems: 'center',
    paddingVertical: AppSpacing.lg,
    gap: 10,
  },
  celebrateCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transferCard: {
    borderRadius: AppRadius.md,
    borderWidth: 1,
    padding: AppSpacing.md,
    gap: AppSpacing.md,
  },
  transferFlowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  transferParty: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  transferArrowWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    flexShrink: 0,
  },
  transferActions: {
    flexDirection: 'row',
    gap: 8,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pill: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: AppRadius.full,
    borderWidth: 1,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});

import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar, Button, Card, EmptyState, InputField, ScreenContainer } from '@/components/ui/Primitives';
import { formatMoney, minorToInputString, parseMoneyToMinor } from '@/domain/money';
import { calculateGroupBalances, type SuggestedSettlement } from '@/domain/settlement';
import type { GroupSnapshot, SettlementRecord } from '@/domain/types';
import { useApp } from '@/state/AppContext';
import { AppRadius, AppSpacing } from '@/theme/tokens';
import { generateUuid } from '@/utils/crypto';

export default function SettlementScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repo, palette, t, identity, saveSettlement, deleteSettlement } = useApp();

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
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenContainer palette={palette}>
      <View style={{ gap: AppSpacing.md }}>
        <Card
          palette={palette}
          style={{ backgroundColor: palette.primarySoft, borderColor: palette.primary }}>
          <Text style={{ color: palette.primaryDark, fontSize: 12, fontWeight: '600' }}>
            {t.settlements.neverMutatesHint}
          </Text>
        </Card>

        <Card palette={palette}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>
            {t.settlements.suggestedTitle}
          </Text>
          {report.suggestedSettlements.length === 0 ? (
            <Text style={{ color: palette.positive, fontWeight: '700', fontSize: 14 }}>
              ✓ {t.settlements.allSettled}
            </Text>
          ) : (
            <View style={{ gap: AppSpacing.sm }}>
              {report.suggestedSettlements.map((s, idx) => (
                <View
                  key={`${s.fromMemberId}-${s.toMemberId}-${idx}`}
                  style={[styles.suggestionRow, { borderColor: palette.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: palette.text, fontWeight: '700', fontSize: 14 }}>
                      {s.fromDisplayName} → {s.toDisplayName}
                    </Text>
                    <Text style={{ color: palette.primary, fontWeight: '800', fontSize: 16 }}>
                      {formatMoney(s.amountMinor, s.currency)}
                    </Text>
                  </View>
                  <Button
                    palette={palette}
                    title={t.settlements.recordButton}
                    variant="secondary"
                    onPress={() => handlePrefill(s)}
                    style={{ minHeight: 38, paddingHorizontal: 12 }}
                  />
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
                  <Pressable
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
                        fontWeight: '600',
                        fontSize: 13,
                      }}>
                      {m.displayName}
                    </Text>
                  </Pressable>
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
                  <Pressable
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
                        fontWeight: '600',
                        fontSize: 13,
                      }}>
                      {m.displayName}
                    </Text>
                  </Pressable>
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
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: palette.text, fontWeight: '600', fontSize: 14 }}>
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
                  <Pressable onPress={() => void handleDeleteSettlement(st.id)} hitSlop={8}>
                    <Ionicons name="trash-outline" size={18} color={palette.negative} />
                  </Pressable>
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
    fontWeight: '700',
    marginBottom: AppSpacing.sm,
  },
  subLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pill: {
    paddingHorizontal: 12,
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

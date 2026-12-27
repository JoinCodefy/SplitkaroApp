import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, StyleSheet, Text, View } from 'react-native';
import { ActivityItemRow } from '@/components/ActivityItemRow';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  ScreenContainer,
  useResponsiveLayout,
} from '@/components/ui/Primitives';
import { EXPENSE_CATEGORY_META } from '@/domain/categories';
import { formatMoney } from '@/domain/money';
import type { ActivityLogRecord, ExpenseBundle, GroupMemberRecord } from '@/domain/types';
import { useApp } from '@/state/AppContext';
import { AppSpacing } from '@/theme/tokens';

export default function ExpenseDetailsScreen() {
  const { id, expenseId } = useLocalSearchParams<{ id: string; expenseId: string }>();
  const router = useRouter();
  const { repo, palette, t, subscribeDataChanges, deleteExpense } = useApp();
  const { stackButtons, isTiny } = useResponsiveLayout();

  const [bundle, setBundle] = useState<ExpenseBundle | null>(null);
  const [members, setMembers] = useState<GroupMemberRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<ActivityLogRecord[]>([]);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    if (!id || !expenseId) return;
    const [b, m, allLogs] = await Promise.all([
      repo.getExpense(expenseId),
      repo.listMembers(id, true),
      repo.listActivityLogs(id, 100),
    ]);
    setBundle(b);
    setMembers(m);
    setAuditLogs(allLogs.filter((l) => l.entityId === expenseId));
  }, [expenseId, id, repo]);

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

  if (!bundle) {
    return (
      <ScreenContainer palette={palette}>
        <EmptyState palette={palette} icon="receipt-outline" title={t.common.loading} subtitle="" />
      </ScreenContainer>
    );
  }

  const { expense, payers, splits } = bundle;
  const catMeta = EXPENSE_CATEGORY_META[expense.category];
  const memberName = (memberId: string) =>
    members.find((m) => m.id === memberId)?.displayName ?? 'Member';

  const handleDelete = () => {
    if (!id) return;
    const runDelete = async () => {
      setDeleting(true);
      try {
        await deleteExpense(expense.id, id);
        router.back();
      } finally {
        setDeleting(false);
      }
    };

    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(t.expenseDetail.confirmDelete)) {
        void runDelete();
      }
      return;
    }

    Alert.alert(t.expenseDetail.deleteExpense, t.expenseDetail.confirmDelete, [
      { text: t.common.cancel, style: 'cancel' },
      { text: t.common.delete, style: 'destructive', onPress: () => void runDelete() },
    ]);
  };

  return (
    <ScreenContainer palette={palette}>
      <View style={{ gap: AppSpacing.md }}>
        <Card palette={palette}>
          <View style={styles.headerRow}>
            <View
              style={[
                styles.catCircle,
                { backgroundColor: palette.mode === 'dark' ? catMeta.bgDark : catMeta.bgLight },
              ]}>
              <Ionicons
                name={catMeta.icon as keyof typeof Ionicons.glyphMap}
                size={26}
                color={catMeta.color}
              />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.title, { color: palette.text }]}>{expense.description}</Text>
              <Text style={{ color: palette.textMuted, fontSize: 13 }}>
                {t.categories[expense.category]} · {expense.expenseDate}
              </Text>
            </View>
          </View>

          <Text
            style={[
              styles.bigAmount,
              isTiny ? { fontSize: 27 } : null,
              { color: palette.primary },
            ]}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
            numberOfLines={1}>
            {formatMoney(expense.amountMinor, expense.currency)}
          </Text>

          <View style={styles.badgesRow}>
            <Badge
              label={`${t.expenseForm.splitMethod}: ${t.splitMethods[expense.splitMethod]}`}
              color={palette.textSecondary}
              backgroundColor={palette.surfaceMuted}
            />
            <Badge
              label={`${t.expenseDetail.revisionLabel} ${expense.revision}`}
              color={palette.info}
              backgroundColor={palette.infoSoft}
            />
          </View>
        </Card>

        <Card palette={palette}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>
            {t.expenseDetail.paidSection}
          </Text>
          <View style={{ gap: AppSpacing.sm }}>
            {payers.map((p) => (
              <View key={p.id} style={styles.personRow}>
                <Avatar name={memberName(p.memberId)} palette={palette} size={32} />
                <Text style={{ flex: 1, minWidth: 0, color: palette.text, fontWeight: '600' }}>
                  {memberName(p.memberId)}
                </Text>
                <Text style={{ color: palette.positive, fontWeight: '700', flexShrink: 0 }}>
                  {formatMoney(p.amountMinor, expense.currency)}
                </Text>
              </View>
            ))}
          </View>
        </Card>

        <Card palette={palette}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>
            {t.expenseDetail.splitSection}
          </Text>
          <View style={{ gap: AppSpacing.sm }}>
            {splits.map((s) => (
              <View
                key={s.id}
                style={[styles.personRow, { opacity: s.included ? 1 : 0.45 }]}>
                <Avatar name={memberName(s.memberId)} palette={palette} size={32} />
                <Text style={{ flex: 1, minWidth: 0, color: palette.text, fontWeight: '600' }}>
                  {memberName(s.memberId)}
                  {!s.included ? ` (${t.expenseForm.excluded})` : ''}
                </Text>
                <Text style={{ color: palette.text, fontWeight: '700', flexShrink: 0 }}>
                  {formatMoney(s.owedMinor, expense.currency)}
                </Text>
              </View>
            ))}
          </View>
        </Card>

        {expense.notes || expense.receiptRef ? (
          <Card palette={palette}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>
              {t.expenseDetail.notesSection}
            </Text>
            {expense.notes ? (
              <Text style={{ color: palette.textSecondary, fontSize: 14, lineHeight: 20 }}>
                {expense.notes}
              </Text>
            ) : null}
            {expense.receiptRef ? (
              <Text style={{ color: palette.info, fontSize: 12, marginTop: 6 }}>
                Receipt: {expense.receiptRef}
              </Text>
            ) : null}
          </Card>
        ) : null}

        <View style={{ flexDirection: stackButtons ? 'column' : 'row', gap: AppSpacing.sm }}>
          <Button
            palette={palette}
            title={t.expenseDetail.editExpense}
            icon="create-outline"
            variant="secondary"
            onPress={() => router.push(`/group/${id}/expense/${expense.id}/edit`)}
            style={stackButtons ? undefined : { flex: 1 }}
          />
          <Button
            palette={palette}
            title={t.expenseDetail.deleteExpense}
            icon="trash-outline"
            variant="danger"
            loading={deleting}
            onPress={handleDelete}
            style={stackButtons ? undefined : { flex: 1 }}
          />
        </View>

        {auditLogs.length > 0 ? (
          <Card palette={palette}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>
              {t.expenseDetail.auditSection}
            </Text>
            {auditLogs.map((log) => (
              <ActivityItemRow key={log.id} log={log} members={members} />
            ))}
          </Card>
        ) : null}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
  },
  catCircle: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
  },
  bigAmount: {
    fontSize: 32,
    fontWeight: '800',
    marginTop: AppSpacing.md,
    fontVariant: ['tabular-nums'],
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: AppSpacing.md,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: AppSpacing.sm,
  },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
  },
});

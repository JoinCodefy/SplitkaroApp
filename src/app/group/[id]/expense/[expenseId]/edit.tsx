import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ExpenseForm } from '@/components/ExpenseForm';
import { EmptyState, ScreenContainer } from '@/components/ui/Primitives';
import type { ExpenseBundle, GroupMemberRecord, GroupRecord } from '@/domain/types';
import { useApp } from '@/state/AppContext';

export default function EditExpenseScreen() {
  const { id, expenseId } = useLocalSearchParams<{ id: string; expenseId: string }>();
  const router = useRouter();
  const { repo, palette, t, saveExpense } = useApp();

  const [group, setGroup] = useState<GroupRecord | null>(null);
  const [members, setMembers] = useState<GroupMemberRecord[]>([]);
  const [bundle, setBundle] = useState<ExpenseBundle | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (!id || !expenseId) return;
    const [g, m, b] = await Promise.all([
      repo.getGroup(id),
      repo.listMembers(id, false),
      repo.getExpense(expenseId),
    ]);
    setGroup(g);
    setMembers(m);
    setBundle(b);
  }, [expenseId, id, repo]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  if (!group || !bundle || members.length === 0) {
    return (
      <ScreenContainer palette={palette}>
        <EmptyState palette={palette} icon="create-outline" title={t.common.loading} subtitle="" />
      </ScreenContainer>
    );
  }

  const handleSubmit = async (updatedBundle: ExpenseBundle) => {
    setSubmitting(true);
    try {
      await saveExpense(updatedBundle, false);
      router.back();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenContainer palette={palette}>
      <ExpenseForm
        groupId={group.id}
        groupType={group.type}
        currency={group.currency}
        members={members}
        defaultPayerMemberId={bundle.expense.paidByMemberId}
        initialBundle={bundle}
        submitting={submitting}
        onSubmit={handleSubmit}
      />
    </ScreenContainer>
  );
}

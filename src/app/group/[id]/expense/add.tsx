import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ExpenseForm } from '@/components/ExpenseForm';
import { EmptyState, ScreenContainer } from '@/components/ui/Primitives';
import type { ExpenseBundle, GroupMemberRecord, GroupRecord } from '@/domain/types';
import { useApp } from '@/state/AppContext';

export default function AddExpenseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { repo, palette, t, identity, saveExpense } = useApp();

  const [group, setGroup] = useState<GroupRecord | null>(null);
  const [members, setMembers] = useState<GroupMemberRecord[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (!id) return;
    const [g, m] = await Promise.all([repo.getGroup(id), repo.listMembers(id, false)]);
    setGroup(g);
    setMembers(m);
  }, [id, repo]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  if (!group || members.length === 0) {
    return (
      <ScreenContainer palette={palette}>
        <EmptyState palette={palette} icon="receipt-outline" title={t.common.loading} subtitle="" />
      </ScreenContainer>
    );
  }

  const defaultPayerId =
    members.find((m) => m.userId === identity?.userId)?.id ?? members[0].id;

  const handleSubmit = async (bundle: ExpenseBundle) => {
    setSubmitting(true);
    try {
      await saveExpense(bundle, true);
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
        defaultPayerMemberId={defaultPayerId}
        submitting={submitting}
        onSubmit={handleSubmit}
      />
    </ScreenContainer>
  );
}

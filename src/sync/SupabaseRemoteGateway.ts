import type { RemoteGroupDelta } from '@/db/repository';
import type {
  ExpenseBundle,
  GroupInviteRecord,
  GroupMemberRecord,
  GroupRecord,
  SettlementRecord,
} from '@/domain/types';
import { getSupabaseClient, isSupabaseConfigured } from '@/services/supabase/client';
import {
  type CreateGroupRemoteInput,
  type InvitePreviewResult,
  type JoinGroupRemoteResult,
  mapRemoteActivity,
  mapRemoteExpenseRecord,
  mapRemoteGroup,
  mapRemoteInvite,
  mapRemoteMember,
  mapRemotePayer,
  mapRemoteSettlement,
  mapRemoteSplit,
  type RemoteSyncGateway,
  type RpcMutationResult,
} from './remoteGateway';

export class SupabaseRemoteGateway implements RemoteSyncGateway {
  async isReady(): Promise<boolean> {
    if (!isSupabaseConfigured()) return false;
    const supabase = getSupabaseClient();
    if (!supabase) return false;
    const { data } = await supabase.auth.getSession();
    return Boolean(data.session?.user);
  }

  async createGroupWithOwner(input: CreateGroupRemoteInput): Promise<RpcMutationResult> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase client not configured.');

    const { data, error } = await supabase.rpc('create_group_with_owner_rpc', {
      p_mutation_id: input.mutationId,
      p_group_id: input.group.id,
      p_name: input.group.name,
      p_type: input.group.type,
      p_currency: input.group.currency,
      p_owner_member_id: input.ownerMember.id,
      p_owner_display_name: input.ownerMember.displayName,
      p_allow_member_edit_all: input.group.allowMemberEditAll,
      p_invite_id: input.invite.id,
      p_invite_token_hash: input.invite.tokenHash,
      p_invite_code_hint: input.invite.codeHint,
      p_invite_expires_at: input.invite.expiresAt,
      p_owner_member_count: Math.max(1, input.ownerMember.memberCount ?? 1),
    });

    if (error) throw new Error(error.message);
    const payload = data as Record<string, unknown>;
    return {
      status: 'applied',
      group: payload.group ? mapRemoteGroup(payload.group as Record<string, unknown>) : undefined,
      member: payload.member
        ? mapRemoteMember(payload.member as Record<string, unknown>)
        : undefined,
      invite: payload.invite
        ? mapRemoteInvite(payload.invite as Record<string, unknown>)
        : undefined,
    };
  }

  async updateGroup(
    mutationId: string,
    group: GroupRecord,
    expectedRevision: number,
    deleted: boolean,
  ): Promise<RpcMutationResult> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase client not configured.');

    const { data, error } = await supabase.rpc('update_group_rpc', {
      p_mutation_id: mutationId,
      p_group_id: group.id,
      p_name: group.name,
      p_type: group.type,
      p_currency: group.currency,
      p_allow_member_edit_all: group.allowMemberEditAll,
      p_expected_revision: expectedRevision,
      p_deleted: deleted,
    });

    if (error) throw new Error(error.message);
    const payload = data as Record<string, unknown>;
    if (payload.status === 'conflict') {
      return {
        status: 'conflict',
        serverRevision: Number(payload.server_revision),
        serverGroup: payload.server_record
          ? mapRemoteGroup(payload.server_record as Record<string, unknown>)
          : undefined,
      };
    }

    return {
      status: 'applied',
      group: payload.group ? mapRemoteGroup(payload.group as Record<string, unknown>) : undefined,
    };
  }

  async rotateGroupInvite(
    mutationId: string,
    invite: GroupInviteRecord,
    revokePrevious: boolean,
  ): Promise<RpcMutationResult> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase client not configured.');

    const { data, error } = await supabase.rpc('rotate_group_invite_rpc', {
      p_mutation_id: mutationId,
      p_group_id: invite.groupId,
      p_invite_id: invite.id,
      p_token_hash: invite.tokenHash,
      p_code_hint: invite.codeHint,
      p_expires_at: invite.expiresAt,
      p_revoke_previous: revokePrevious,
    });

    if (error) throw new Error(error.message);
    const payload = data as Record<string, unknown>;
    return {
      status: 'applied',
      invite: payload.invite
        ? mapRemoteInvite(payload.invite as Record<string, unknown>)
        : undefined,
    };
  }

  async revokeGroupInvites(mutationId: string, groupId: string): Promise<RpcMutationResult> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase client not configured.');

    const { error } = await supabase.rpc('revoke_group_invites_rpc', {
      p_mutation_id: mutationId,
      p_group_id: groupId,
    });

    if (error) throw new Error(error.message);
    return { status: 'applied' };
  }

  async upsertMember(
    mutationId: string,
    member: GroupMemberRecord,
    expectedRevision: number,
    deleted: boolean,
  ): Promise<RpcMutationResult> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase client not configured.');

    const { data, error } = await supabase.rpc('upsert_group_member_rpc', {
      p_mutation_id: mutationId,
      p_group_id: member.groupId,
      p_member_id: member.id,
      p_display_name: member.displayName,
      p_role: member.role,
      p_status: member.status,
      p_expected_revision: expectedRevision,
      p_deleted: deleted,
      p_member_count: Math.max(1, member.memberCount ?? 1),
    });

    if (error) throw new Error(error.message);
    const payload = data as Record<string, unknown>;
    if (payload.status === 'conflict') {
      return {
        status: 'conflict',
        serverRevision: Number(payload.server_revision),
        serverMember: payload.server_record
          ? mapRemoteMember(payload.server_record as Record<string, unknown>)
          : undefined,
      };
    }

    return {
      status: 'applied',
      member: payload.member
        ? mapRemoteMember(payload.member as Record<string, unknown>)
        : undefined,
    };
  }

  async upsertExpense(
    mutationId: string,
    bundle: ExpenseBundle,
    expectedRevision: number,
    deleted: boolean,
  ): Promise<RpcMutationResult> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase client not configured.');

    const { expense, payers, splits } = bundle;
    const { data, error } = await supabase.rpc('upsert_expense_rpc', {
      p_mutation_id: mutationId,
      p_expense_id: expense.id,
      p_group_id: expense.groupId,
      p_description: expense.description,
      p_amount_minor: expense.amountMinor,
      p_currency: expense.currency,
      p_paid_by_member_id: expense.paidByMemberId,
      p_category: expense.category,
      p_expense_date: expense.expenseDate,
      p_notes: expense.notes,
      p_receipt_ref: expense.receiptRef,
      p_split_method: expense.splitMethod,
      p_payers: payers.map((p) => ({
        id: p.id,
        member_id: p.memberId,
        amount_minor: p.amountMinor,
      })),
      p_splits: splits.map((s) => ({
        id: s.id,
        member_id: s.memberId,
        owed_minor: s.owedMinor,
        share_value: s.shareValue,
        included: s.included,
      })),
      p_expected_revision: expectedRevision,
      p_deleted: deleted,
    });

    if (error) throw new Error(error.message);
    const payload = data as Record<string, unknown>;

    if (payload.status === 'conflict') {
      const serverExp = payload.server_record
        ? mapRemoteExpenseRecord(payload.server_record as Record<string, unknown>)
        : undefined;
      const serverPayers = Array.isArray(payload.server_payers)
        ? (payload.server_payers as Record<string, unknown>[]).map(mapRemotePayer)
        : [];
      const serverSplits = Array.isArray(payload.server_splits)
        ? (payload.server_splits as Record<string, unknown>[]).map(mapRemoteSplit)
        : [];
      return {
        status: 'conflict',
        serverRevision: Number(payload.server_revision),
        serverExpense: serverExp
          ? { expense: serverExp, payers: serverPayers, splits: serverSplits }
          : undefined,
      };
    }

    const exp = payload.expense
      ? mapRemoteExpenseRecord(payload.expense as Record<string, unknown>)
      : undefined;
    const outPayers = Array.isArray(payload.payers)
      ? (payload.payers as Record<string, unknown>[]).map(mapRemotePayer)
      : [];
    const outSplits = Array.isArray(payload.splits)
      ? (payload.splits as Record<string, unknown>[]).map(mapRemoteSplit)
      : [];

    return {
      status: 'applied',
      expense: exp ? { expense: exp, payers: outPayers, splits: outSplits } : undefined,
    };
  }

  async upsertSettlement(
    mutationId: string,
    settlement: SettlementRecord,
    expectedRevision: number,
    deleted: boolean,
  ): Promise<RpcMutationResult> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase client not configured.');

    const { data, error } = await supabase.rpc('upsert_settlement_rpc', {
      p_mutation_id: mutationId,
      p_settlement_id: settlement.id,
      p_group_id: settlement.groupId,
      p_from_member_id: settlement.fromMemberId,
      p_to_member_id: settlement.toMemberId,
      p_amount_minor: settlement.amountMinor,
      p_currency: settlement.currency,
      p_settled_at: settlement.settledAt,
      p_notes: settlement.notes,
      p_expected_revision: expectedRevision,
      p_deleted: deleted,
    });

    if (error) throw new Error(error.message);
    const payload = data as Record<string, unknown>;
    if (payload.status === 'conflict') {
      return {
        status: 'conflict',
        serverRevision: Number(payload.server_revision),
        serverSettlement: payload.server_record
          ? mapRemoteSettlement(payload.server_record as Record<string, unknown>)
          : undefined,
      };
    }

    return {
      status: 'applied',
      settlement: payload.settlement
        ? mapRemoteSettlement(payload.settlement as Record<string, unknown>)
        : undefined,
    };
  }

  async previewGroupInvite(rawToken: string): Promise<InvitePreviewResult | null> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase client not configured.');

    const { data, error } = await supabase.rpc('preview_group_by_invite_rpc', {
      p_raw_token: rawToken,
    });

    if (error) {
      // Backwards compatibility if migration 0005 is not applied yet
      if (
        error.code === 'PGRST202' ||
        error.message.toLowerCase().includes('could not find the function')
      ) {
        return null;
      }
      throw new Error(error.message);
    }

    const payload = data as Record<string, unknown>;
    const rawGroup = payload.group as Record<string, unknown>;
    const rawClaimable = Array.isArray(payload.claimable_members)
      ? (payload.claimable_members as Record<string, unknown>[])
      : [];

    return {
      group: {
        id: String(rawGroup.id),
        name: String(rawGroup.name),
        type: String(rawGroup.type) as InvitePreviewResult['group']['type'],
        currency: String(rawGroup.currency) as InvitePreviewResult['group']['currency'],
      },
      alreadyMember: payload.already_member
        ? mapRemoteMember(payload.already_member as Record<string, unknown>)
        : null,
      claimableMembers: rawClaimable.map((m) => ({
        id: String(m.id),
        displayName: String(m.display_name),
        memberCount: Math.max(1, Number(m.member_count ?? 1)),
      })),
    };
  }

  async joinGroupByInvite(
    rawToken: string,
    displayName: string,
    memberId: string,
    claimMemberId?: string,
  ): Promise<JoinGroupRemoteResult> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase client not configured.');

    const params: Record<string, unknown> = {
      p_raw_token: rawToken,
      p_display_name: displayName,
      p_member_id: memberId,
    };
    if (claimMemberId) {
      params.p_claim_member_id = claimMemberId;
    }

    const { data, error } = await supabase.rpc('join_group_by_invite_rpc', params);

    if (error) throw new Error(error.message);
    const payload = data as Record<string, unknown>;
    return {
      group: mapRemoteGroup(payload.group as Record<string, unknown>),
      member: mapRemoteMember(payload.member as Record<string, unknown>),
    };
  }

  async listMyGroups(): Promise<GroupRecord[]> {
    const supabase = getSupabaseClient();
    if (!supabase) return [];

    const { data, error } = await supabase.rpc('list_my_groups_rpc');
    if (error) throw new Error(error.message);
    if (!Array.isArray(data)) return [];
    return (data as Record<string, unknown>[]).map(mapRemoteGroup);
  }

  async pullGroupDelta(groupId: string, sinceIso: string): Promise<RemoteGroupDelta> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase client not configured.');

    const { data, error } = await supabase.rpc('pull_group_delta_rpc', {
      p_group_id: groupId,
      p_since: sinceIso,
    });

    if (error) throw new Error(error.message);
    const payload = data as Record<string, unknown>;

    const rawExpenses = Array.isArray(payload.expenses)
      ? (payload.expenses as Record<string, unknown>[]).map(mapRemoteExpenseRecord)
      : [];
    const rawPayers = Array.isArray(payload.expense_payers)
      ? (payload.expense_payers as Record<string, unknown>[]).map(mapRemotePayer)
      : [];
    const rawSplits = Array.isArray(payload.expense_splits)
      ? (payload.expense_splits as Record<string, unknown>[]).map(mapRemoteSplit)
      : [];

    const payersMap = new Map<string, ReturnType<typeof mapRemotePayer>[]>();
    for (const p of rawPayers) {
      const list = payersMap.get(p.expenseId) ?? [];
      list.push(p);
      payersMap.set(p.expenseId, list);
    }

    const splitsMap = new Map<string, ReturnType<typeof mapRemoteSplit>[]>();
    for (const s of rawSplits) {
      const list = splitsMap.get(s.expenseId) ?? [];
      list.push(s);
      splitsMap.set(s.expenseId, list);
    }

    const expenses: ExpenseBundle[] = rawExpenses.map((expense) => ({
      expense,
      payers: payersMap.get(expense.id) ?? [],
      splits: splitsMap.get(expense.id) ?? [],
    }));

    return {
      serverTime: String(payload.server_time ?? new Date().toISOString()),
      group: payload.group ? mapRemoteGroup(payload.group as Record<string, unknown>) : null,
      members: Array.isArray(payload.members)
        ? (payload.members as Record<string, unknown>[]).map(mapRemoteMember)
        : [],
      expenses,
      settlements: Array.isArray(payload.settlements)
        ? (payload.settlements as Record<string, unknown>[]).map(mapRemoteSettlement)
        : [],
      invites: Array.isArray(payload.invites)
        ? (payload.invites as Record<string, unknown>[]).map(mapRemoteInvite)
        : [],
      activityLogs: Array.isArray(payload.activity_logs)
        ? (payload.activity_logs as Record<string, unknown>[]).map(mapRemoteActivity)
        : [],
    };
  }

  subscribeToRealtime(
    groupIds: string[],
    onGroupChanged: (groupId: string) => void,
  ): () => void {
    const supabase = getSupabaseClient();
    if (!supabase || groupIds.length === 0) {
      return () => {};
    }

    const groupSet = new Set(groupIds);
    const channelName = `splitkaro-rt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const channel = supabase.channel(channelName);

    const handleChange = (payload: { new?: Record<string, unknown>; old?: Record<string, unknown> }) => {
      const row = payload.new ?? payload.old;
      const gid = (row?.group_id ?? row?.id) as string | undefined;
      if (gid && groupSet.has(gid)) {
        onGroupChanged(gid);
      }
    };

    channel
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'groups' },
        handleChange,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'group_members' },
        handleChange,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'expenses' },
        handleChange,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'settlements' },
        handleChange,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'activity_logs' },
        handleChange,
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }

  async registerPushSubscription(input: {
    deviceId: string;
    platform: 'web' | 'android' | 'ios';
    expoPushToken?: string | null;
    webPushSubscription?: Record<string, unknown> | null;
  }): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const { error } = await supabase.rpc('upsert_push_subscription_rpc', {
      p_device_id: input.deviceId,
      p_platform: input.platform,
      p_expo_push_token: input.expoPushToken ?? null,
      p_web_push_subscription: input.webPushSubscription ?? null,
      p_enabled: true,
    });

    if (
      error &&
      error.code !== 'PGRST202' &&
      !error.message.toLowerCase().includes('could not find the function')
    ) {
      throw new Error(error.message);
    }
  }
}

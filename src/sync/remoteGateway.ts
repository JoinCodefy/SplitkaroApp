import type { RemoteGroupDelta } from '@/db/repository';
import type {
  ActivityLogRecord,
  CurrencyCode,
  ExpenseBundle,
  ExpenseCategory,
  ExpensePayerRecord,
  ExpenseRecord,
  ExpenseSplitRecord,
  GroupInviteRecord,
  GroupMemberRecord,
  GroupRecord,
  GroupType,
  MemberRole,
  MemberStatus,
  SettlementRecord,
  SplitMethod,
  SyncEntityType,
} from '@/domain/types';

export type RpcMutationResult =
  | {
      status: 'applied';
      group?: GroupRecord;
      member?: GroupMemberRecord;
      invite?: GroupInviteRecord;
      expense?: ExpenseBundle;
      settlement?: SettlementRecord;
    }
  | {
      status: 'conflict';
      serverRevision: number;
      serverGroup?: GroupRecord;
      serverMember?: GroupMemberRecord;
      serverExpense?: ExpenseBundle;
      serverSettlement?: SettlementRecord;
    };

export interface CreateGroupRemoteInput {
  mutationId: string;
  group: GroupRecord;
  ownerMember: GroupMemberRecord;
  invite: {
    id: string;
    tokenHash: string;
    codeHint: string;
    expiresAt: string;
  };
}

export interface JoinGroupRemoteResult {
  group: GroupRecord;
  member: GroupMemberRecord;
}

export interface ClaimableMemberCandidate {
  id: string;
  displayName: string;
  memberCount: number;
}

export interface InvitePreviewResult {
  group: {
    id: string;
    name: string;
    type: GroupType;
    currency: CurrencyCode;
  };
  alreadyMember: GroupMemberRecord | null;
  claimableMembers: ClaimableMemberCandidate[];
}

export interface RemoteSyncGateway {
  isReady(): Promise<boolean>;

  createGroupWithOwner(input: CreateGroupRemoteInput): Promise<RpcMutationResult>;
  updateGroup(
    mutationId: string,
    group: GroupRecord,
    expectedRevision: number,
    deleted: boolean,
  ): Promise<RpcMutationResult>;
  rotateGroupInvite(
    mutationId: string,
    invite: GroupInviteRecord,
    revokePrevious: boolean,
  ): Promise<RpcMutationResult>;
  revokeGroupInvites(mutationId: string, groupId: string): Promise<RpcMutationResult>;
  upsertMember(
    mutationId: string,
    member: GroupMemberRecord,
    expectedRevision: number,
    deleted: boolean,
  ): Promise<RpcMutationResult>;
  upsertExpense(
    mutationId: string,
    bundle: ExpenseBundle,
    expectedRevision: number,
    deleted: boolean,
  ): Promise<RpcMutationResult>;
  upsertSettlement(
    mutationId: string,
    settlement: SettlementRecord,
    expectedRevision: number,
    deleted: boolean,
  ): Promise<RpcMutationResult>;

  previewGroupInvite?(rawToken: string): Promise<InvitePreviewResult | null>;
  joinGroupByInvite(
    rawToken: string,
    displayName: string,
    memberId: string,
    claimMemberId?: string,
  ): Promise<JoinGroupRemoteResult>;
  listMyGroups(): Promise<GroupRecord[]>;
  pullGroupDelta(groupId: string, sinceIso: string): Promise<RemoteGroupDelta>;

  subscribeToRealtime(
    groupIds: string[],
    onGroupChanged: (groupId: string) => void,
  ): () => void;

  registerPushSubscription?(input: {
    deviceId: string;
    platform: 'web' | 'android' | 'ios';
    expoPushToken?: string | null;
    webPushSubscription?: Record<string, unknown> | null;
  }): Promise<void>;
}

// Snake-case <-> camelCase mappers for Supabase PostgreSQL JSON responses

export function mapRemoteGroup(raw: Record<string, unknown>): GroupRecord {
  return {
    id: String(raw.id),
    name: String(raw.name),
    type: String(raw.type) as GroupType,
    currency: String(raw.currency) as CurrencyCode,
    ownerUserId: String(raw.owner_user_id),
    allowMemberEditAll: Boolean(raw.allow_member_edit_all),
    revision: Number(raw.revision),
    createdAt: String(raw.created_at),
    updatedAt: String(raw.updated_at),
    deletedAt: raw.deleted_at ? String(raw.deleted_at) : null,
  };
}

export function mapRemoteMember(raw: Record<string, unknown>): GroupMemberRecord {
  return {
    id: String(raw.id),
    groupId: String(raw.group_id),
    userId: raw.user_id ? String(raw.user_id) : null,
    displayName: String(raw.display_name),
    memberCount: Math.max(1, Number(raw.member_count ?? 1)),
    role: String(raw.role) as MemberRole,
    status: String(raw.status) as MemberStatus,
    revision: Number(raw.revision),
    createdAt: String(raw.created_at),
    updatedAt: String(raw.updated_at),
    deletedAt: raw.deleted_at ? String(raw.deleted_at) : null,
  };
}

export function mapRemoteInvite(raw: Record<string, unknown>): GroupInviteRecord {
  return {
    id: String(raw.id),
    groupId: String(raw.group_id),
    tokenHash: String(raw.token_hash),
    rawTokenLocal: null,
    codeHint: String(raw.code_hint),
    createdByUserId: String(raw.created_by_user_id),
    expiresAt: String(raw.expires_at),
    revokedAt: raw.revoked_at ? String(raw.revoked_at) : null,
    maxUses: Number(raw.max_uses),
    useCount: Number(raw.use_count),
    createdAt: String(raw.created_at),
  };
}

export function mapRemoteExpenseRecord(raw: Record<string, unknown>): ExpenseRecord {
  return {
    id: String(raw.id),
    groupId: String(raw.group_id),
    description: String(raw.description),
    amountMinor: Number(raw.amount_minor),
    currency: String(raw.currency) as CurrencyCode,
    paidByMemberId: String(raw.paid_by_member_id),
    createdByUserId: String(raw.created_by_user_id),
    category: String(raw.category) as ExpenseCategory,
    expenseDate: String(raw.expense_date).slice(0, 10),
    notes: String(raw.notes ?? ''),
    receiptRef: raw.receipt_ref ? String(raw.receipt_ref) : null,
    splitMethod: String(raw.split_method) as SplitMethod,
    revision: Number(raw.revision),
    createdAt: String(raw.created_at),
    updatedAt: String(raw.updated_at),
    deletedAt: raw.deleted_at ? String(raw.deleted_at) : null,
  };
}

export function mapRemotePayer(raw: Record<string, unknown>): ExpensePayerRecord {
  return {
    id: String(raw.id),
    expenseId: String(raw.expense_id),
    groupId: String(raw.group_id),
    memberId: String(raw.member_id),
    amountMinor: Number(raw.amount_minor),
  };
}

export function mapRemoteSplit(raw: Record<string, unknown>): ExpenseSplitRecord {
  return {
    id: String(raw.id),
    expenseId: String(raw.expense_id),
    groupId: String(raw.group_id),
    memberId: String(raw.member_id),
    owedMinor: Number(raw.owed_minor),
    shareValue: Number(raw.share_value ?? 0),
    included: Boolean(raw.included ?? true),
  };
}

export function mapRemoteSettlement(raw: Record<string, unknown>): SettlementRecord {
  return {
    id: String(raw.id),
    groupId: String(raw.group_id),
    fromMemberId: String(raw.from_member_id),
    toMemberId: String(raw.to_member_id),
    amountMinor: Number(raw.amount_minor),
    currency: String(raw.currency) as CurrencyCode,
    settledAt: String(raw.settled_at),
    notes: String(raw.notes ?? ''),
    createdByUserId: String(raw.created_by_user_id),
    revision: Number(raw.revision),
    createdAt: String(raw.created_at),
    updatedAt: String(raw.updated_at),
    deletedAt: raw.deleted_at ? String(raw.deleted_at) : null,
  };
}

export function mapRemoteActivity(raw: Record<string, unknown>): ActivityLogRecord {
  return {
    id: String(raw.id),
    groupId: String(raw.group_id),
    actorUserId: String(raw.actor_user_id),
    actorMemberId: raw.actor_member_id ? String(raw.actor_member_id) : null,
    action: String(raw.action),
    entityType: String(raw.entity_type) as SyncEntityType,
    entityId: String(raw.entity_id),
    payload: (raw.payload as Record<string, unknown>) ?? {},
    createdAt: String(raw.created_at),
  };
}

import type {
  ActivityLogRecord,
  CurrencyCode,
  ExpenseBundle,
  GroupInviteRecord,
  GroupMemberRecord,
  GroupRecord,
  GroupSnapshot,
  GroupType,
  OutboxStatus,
  SettlementRecord,
  SyncOutboxRecord,
} from '@/domain/types';

export interface CreateGroupOfflineInput {
  groupId: string;
  name: string;
  type: GroupType;
  currency: CurrencyCode;
  ownerUserId: string;
  ownerMemberId: string;
  ownerDisplayName: string;
  ownerMemberCount?: number;
  allowMemberEditAll: boolean;
  inviteId: string;
  inviteTokenHash: string;
  inviteRawTokenLocal: string;
  inviteCodeHint: string;
  inviteExpiresAt: string;
  initialFriendNames: { memberId: string; displayName: string; memberCount?: number }[];
}

export interface RemoteGroupDelta {
  serverTime: string;
  group: GroupRecord | null;
  members: GroupMemberRecord[];
  expenses: ExpenseBundle[];
  settlements: SettlementRecord[];
  invites: GroupInviteRecord[];
  activityLogs: ActivityLogRecord[];
}

export interface BackupDataPayload {
  groups: GroupRecord[];
  members: GroupMemberRecord[];
  expenses: ExpenseBundle[];
  settlements: SettlementRecord[];
  activityLogs: ActivityLogRecord[];
  invites: GroupInviteRecord[];
}

export interface BackupImportPlan {
  groupsToUpsert: GroupRecord[];
  membersToUpsert: GroupMemberRecord[];
  expensesToUpsert: ExpenseBundle[];
  settlementsToUpsert: SettlementRecord[];
  activityLogsToInsert: ActivityLogRecord[];
  invitesToUpsert: GroupInviteRecord[];
}

export interface LocalRepository {
  init(): Promise<void>;
  getSchemaVersion(): Promise<number>;

  getMetadata(key: string): Promise<string | null>;
  setMetadata(key: string, value: string): Promise<void>;

  listGroups(includeDeleted?: boolean): Promise<GroupRecord[]>;
  getGroup(groupId: string): Promise<GroupRecord | null>;
  getGroupSnapshot(groupId: string): Promise<GroupSnapshot | null>;

  listMembers(groupId: string, includeRemoved?: boolean): Promise<GroupMemberRecord[]>;
  listAllMembers(): Promise<GroupMemberRecord[]>;

  listExpenses(groupId: string, includeDeleted?: boolean): Promise<ExpenseBundle[]>;
  getExpense(expenseId: string): Promise<ExpenseBundle | null>;

  listSettlements(groupId: string, includeDeleted?: boolean): Promise<SettlementRecord[]>;
  listInvites(groupId: string): Promise<GroupInviteRecord[]>;
  listActivityLogs(groupId?: string, limit?: number): Promise<ActivityLogRecord[]>;

  createGroupOfflineFirst(input: CreateGroupOfflineInput): Promise<{
    group: GroupRecord;
    ownerMember: GroupMemberRecord;
    invite: GroupInviteRecord;
    mutationId: string;
  }>;

  saveGroupUpdate(
    group: GroupRecord,
    actorUserId: string,
    actorMemberId: string | null,
    deleted?: boolean,
  ): Promise<void>;

  saveInviteRotation(
    invite: GroupInviteRecord,
    actorUserId: string,
    actorMemberId: string | null,
    revokePrevious?: boolean,
  ): Promise<void>;

  revokeGroupInvitesLocal(
    groupId: string,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void>;

  upsertMemberLocal(
    member: GroupMemberRecord,
    isNew: boolean,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void>;

  upsertExpenseLocal(
    bundle: ExpenseBundle,
    isNew: boolean,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void>;

  softDeleteExpenseLocal(
    expenseId: string,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void>;

  upsertSettlementLocal(
    settlement: SettlementRecord,
    isNew: boolean,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void>;

  softDeleteSettlementLocal(
    settlementId: string,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void>;

  listOutbox(statuses?: OutboxStatus[]): Promise<SyncOutboxRecord[]>;
  updateOutboxItem(mutationId: string, patch: Partial<SyncOutboxRecord>): Promise<void>;
  removeOutboxItem(mutationId: string): Promise<void>;

  applyAuthoritativeGroupDelta(delta: RemoteGroupDelta): Promise<void>;
  applyRemoteJoinedGroup(group: GroupRecord, member: GroupMemberRecord): Promise<void>;
  replaceLocalGroupFromServer(group: GroupRecord): Promise<void>;
  replaceLocalMemberFromServer(member: GroupMemberRecord): Promise<void>;
  replaceLocalExpenseFromServer(bundle: ExpenseBundle): Promise<void>;
  replaceLocalSettlementFromServer(settlement: SettlementRecord): Promise<void>;

  getAllDataForBackup(): Promise<BackupDataPayload>;
  applyBackupImport(plan: BackupImportPlan): Promise<void>;
}

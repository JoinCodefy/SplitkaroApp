import { Dexie, type Table } from 'dexie';
import type {
  ActivityLogRecord,
  ExpenseBundle,
  ExpensePayerRecord,
  ExpenseRecord,
  ExpenseSplitRecord,
  GroupInviteRecord,
  GroupMemberRecord,
  GroupRecord,
  GroupSnapshot,
  OutboxStatus,
  SettlementRecord,
  SyncMetadataRecord,
  SyncOutboxRecord,
} from '@/domain/types';
import { generateUuid } from '@/utils/crypto';
import type {
  BackupDataPayload,
  BackupImportPlan,
  CreateGroupOfflineInput,
  LocalRepository,
  RemoteGroupDelta,
} from '../repository';

class SplitKaroDexieDb extends Dexie {
  groups!: Table<GroupRecord, string>;
  group_invites!: Table<GroupInviteRecord, string>;
  group_members!: Table<GroupMemberRecord, string>;
  expenses!: Table<ExpenseRecord, string>;
  expense_payers!: Table<ExpensePayerRecord, string>;
  expense_splits!: Table<ExpenseSplitRecord, string>;
  settlements!: Table<SettlementRecord, string>;
  activity_logs!: Table<ActivityLogRecord, string>;
  sync_outbox!: Table<SyncOutboxRecord, string>;
  sync_metadata!: Table<SyncMetadataRecord, string>;

  constructor(name = 'splitkaro_db', options?: { indexedDB?: IDBFactory; IDBKeyRange?: typeof IDBKeyRange }) {
    super(name, options);

    this.version(1).stores({
      groups: 'id, updatedAt, deletedAt',
      group_invites: 'id, groupId, revokedAt, createdAt',
      group_members: 'id, groupId, userId, status, deletedAt',
      expenses: 'id, groupId, expenseDate, updatedAt, deletedAt',
      expense_payers: 'id, expenseId, groupId, memberId',
      expense_splits: 'id, expenseId, groupId, memberId',
      settlements: 'id, groupId, settledAt, updatedAt, deletedAt',
      activity_logs: 'id, groupId, createdAt',
      sync_outbox: 'mutationId, entityType, entityId, groupId, status, nextRetryAt, createdAt',
      sync_metadata: 'key, updatedAt',
    });

    this.version(2).stores({
      groups: 'id, updatedAt, deletedAt',
      group_invites: 'id, groupId, tokenHash, revokedAt, createdAt',
      group_members: 'id, groupId, userId, status, deletedAt',
      expenses: 'id, groupId, expenseDate, updatedAt, deletedAt',
      expense_payers: 'id, expenseId, groupId, memberId',
      expense_splits: 'id, expenseId, groupId, memberId',
      settlements: 'id, groupId, settledAt, updatedAt, deletedAt',
      activity_logs: 'id, groupId, createdAt',
      sync_outbox: 'mutationId, entityType, entityId, groupId, status, nextRetryAt, createdAt',
      sync_metadata: 'key, updatedAt',
    });

    this.version(3)
      .stores({
        groups: 'id, updatedAt, deletedAt',
        group_invites: 'id, groupId, tokenHash, revokedAt, createdAt',
        group_members: 'id, groupId, userId, status, deletedAt',
        expenses: 'id, groupId, expenseDate, updatedAt, deletedAt',
        expense_payers: 'id, expenseId, groupId, memberId',
        expense_splits: 'id, expenseId, groupId, memberId',
        settlements: 'id, groupId, settledAt, updatedAt, deletedAt',
        activity_logs: 'id, groupId, createdAt',
        sync_outbox: 'mutationId, entityType, entityId, groupId, status, nextRetryAt, createdAt',
        sync_metadata: 'key, updatedAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('group_members')
          .toCollection()
          .modify((member: Partial<GroupMemberRecord>) => {
            if (!member.memberCount || member.memberCount < 1) {
              member.memberCount = 1;
            }
          });
      });
  }
}

export class DexieRepository implements LocalRepository {
  private readonly db: SplitKaroDexieDb;
  private initialized = false;

  constructor(
    dbName = 'splitkaro_db',
    options?: { indexedDB?: IDBFactory; IDBKeyRange?: typeof IDBKeyRange },
  ) {
    this.db = new SplitKaroDexieDb(dbName, options);
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    await this.db.open();
    this.initialized = true;
  }

  async getSchemaVersion(): Promise<number> {
    await this.init();
    return this.db.verno;
  }

  async getMetadata(key: string): Promise<string | null> {
    await this.init();
    const row = await this.db.sync_metadata.get(key);
    return row?.value ?? null;
  }

  async setMetadata(key: string, value: string): Promise<void> {
    await this.init();
    await this.db.sync_metadata.put({
      key,
      value,
      updatedAt: new Date().toISOString(),
    });
  }

  async listGroups(includeDeleted = false): Promise<GroupRecord[]> {
    await this.init();
    const all = await this.db.groups.toArray();
    const filtered = includeDeleted ? all : all.filter((g) => g.deletedAt === null);
    return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getGroup(groupId: string): Promise<GroupRecord | null> {
    await this.init();
    return (await this.db.groups.get(groupId)) ?? null;
  }

  async getGroupSnapshot(groupId: string): Promise<GroupSnapshot | null> {
    const group = await this.getGroup(groupId);
    if (!group) return null;
    const [members, expenses, settlements, invites, activityLogs] = await Promise.all([
      this.listMembers(groupId, false),
      this.listExpenses(groupId, false),
      this.listSettlements(groupId, false),
      this.listInvites(groupId),
      this.listActivityLogs(groupId, 100),
    ]);
    return { group, members, expenses, settlements, invites, activityLogs };
  }

  async listMembers(groupId: string, includeRemoved = false): Promise<GroupMemberRecord[]> {
    await this.init();
    const rows = await this.db.group_members.where('groupId').equals(groupId).toArray();
    const filtered = rows
      .filter((m) =>
        includeRemoved ? m.deletedAt === null : m.status === 'active' && m.deletedAt === null,
      )
      .map((m) => ({ ...m, memberCount: Math.max(1, m.memberCount ?? 1) }));
    return filtered.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async listAllMembers(): Promise<GroupMemberRecord[]> {
    await this.init();
    const rows = await this.db.group_members.toArray();
    return rows
      .filter((m) => m.deletedAt === null)
      .map((m) => ({ ...m, memberCount: Math.max(1, m.memberCount ?? 1) }));
  }

  async listExpenses(groupId: string, includeDeleted = false): Promise<ExpenseBundle[]> {
    await this.init();
    const [expenses, payers, splits] = await Promise.all([
      this.db.expenses.where('groupId').equals(groupId).toArray(),
      this.db.expense_payers.where('groupId').equals(groupId).toArray(),
      this.db.expense_splits.where('groupId').equals(groupId).toArray(),
    ]);

    const filtered = includeDeleted ? expenses : expenses.filter((e) => e.deletedAt === null);
    filtered.sort(
      (a, b) =>
        b.expenseDate.localeCompare(a.expenseDate) || b.createdAt.localeCompare(a.createdAt),
    );

    const payersMap = new Map<string, ExpensePayerRecord[]>();
    for (const p of payers) {
      const list = payersMap.get(p.expenseId) ?? [];
      list.push(p);
      payersMap.set(p.expenseId, list);
    }

    const splitsMap = new Map<string, ExpenseSplitRecord[]>();
    for (const s of splits) {
      const list = splitsMap.get(s.expenseId) ?? [];
      list.push(s);
      splitsMap.set(s.expenseId, list);
    }

    return filtered.map((expense) => ({
      expense,
      payers: payersMap.get(expense.id) ?? [],
      splits: splitsMap.get(expense.id) ?? [],
    }));
  }

  async getExpense(expenseId: string): Promise<ExpenseBundle | null> {
    await this.init();
    const expense = await this.db.expenses.get(expenseId);
    if (!expense) return null;
    const [payers, splits] = await Promise.all([
      this.db.expense_payers.where('expenseId').equals(expenseId).toArray(),
      this.db.expense_splits.where('expenseId').equals(expenseId).toArray(),
    ]);
    return { expense, payers, splits };
  }

  async listSettlements(groupId: string, includeDeleted = false): Promise<SettlementRecord[]> {
    await this.init();
    const rows = await this.db.settlements.where('groupId').equals(groupId).toArray();
    const filtered = includeDeleted ? rows : rows.filter((s) => s.deletedAt === null);
    return filtered.sort((a, b) => b.settledAt.localeCompare(a.settledAt));
  }

  async listInvites(groupId: string): Promise<GroupInviteRecord[]> {
    await this.init();
    const rows = await this.db.group_invites.where('groupId').equals(groupId).toArray();
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async listActivityLogs(groupId?: string, limit = 100): Promise<ActivityLogRecord[]> {
    await this.init();
    const rows = groupId
      ? await this.db.activity_logs.where('groupId').equals(groupId).toArray()
      : await this.db.activity_logs.toArray();
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  }

  async createGroupOfflineFirst(input: CreateGroupOfflineInput): Promise<{
    group: GroupRecord;
    ownerMember: GroupMemberRecord;
    invite: GroupInviteRecord;
    mutationId: string;
  }> {
    await this.init();
    const now = new Date().toISOString();

    const group: GroupRecord = {
      id: input.groupId,
      name: input.name.trim(),
      type: input.type,
      currency: input.currency,
      ownerUserId: input.ownerUserId,
      allowMemberEditAll: input.allowMemberEditAll,
      revision: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };

    const ownerMember: GroupMemberRecord = {
      id: input.ownerMemberId,
      groupId: input.groupId,
      userId: input.ownerUserId,
      displayName: input.ownerDisplayName.trim() || 'Guest',
      memberCount: Math.max(1, input.ownerMemberCount ?? 1),
      role: 'owner',
      status: 'active',
      revision: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };

    const invite: GroupInviteRecord = {
      id: input.inviteId,
      groupId: input.groupId,
      tokenHash: input.inviteTokenHash,
      rawTokenLocal: input.inviteRawTokenLocal,
      codeHint: input.inviteCodeHint,
      createdByUserId: input.ownerUserId,
      expiresAt: input.inviteExpiresAt,
      revokedAt: null,
      maxUses: 100,
      useCount: 0,
      createdAt: now,
    };

    const mutationId = generateUuid();

    await this.db.transaction(
      'rw',
      [
        this.db.groups,
        this.db.group_members,
        this.db.group_invites,
        this.db.activity_logs,
        this.db.sync_outbox,
      ],
      async () => {
        await this.db.groups.put(group);
        await this.db.group_members.put(ownerMember);
        await this.db.group_invites.put(invite);
        await this.db.activity_logs.put({
          id: generateUuid(),
          groupId: group.id,
          actorUserId: input.ownerUserId,
          actorMemberId: ownerMember.id,
          action: 'group_created',
          entityType: 'group',
          entityId: group.id,
          payload: { name: group.name, currency: group.currency, type: group.type },
          createdAt: now,
        });
        await this.db.sync_outbox.put({
          mutationId,
          entityType: 'group',
          entityId: group.id,
          groupId: group.id,
          operation: 'create_group',
          expectedRevision: 0,
          payloadJson: JSON.stringify({
            group,
            ownerMember,
            invite: {
              id: invite.id,
              tokenHash: invite.tokenHash,
              codeHint: invite.codeHint,
              expiresAt: invite.expiresAt,
            },
          }),
          status: 'pending',
          retryCount: 0,
          nextRetryAt: now,
          lastError: null,
          createdAt: now,
          updatedAt: now,
        });

        for (const friend of input.initialFriendNames) {
          const cleanName = friend.displayName.trim();
          if (!cleanName) continue;
          const friendMember: GroupMemberRecord = {
            id: friend.memberId,
            groupId: group.id,
            userId: null,
            displayName: cleanName,
            memberCount: Math.max(1, friend.memberCount ?? 1),
            role: 'member',
            status: 'active',
            revision: 1,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
          };
          await this.db.group_members.put(friendMember);
          await this.db.sync_outbox.put({
            mutationId: generateUuid(),
            entityType: 'member',
            entityId: friendMember.id,
            groupId: group.id,
            operation: 'upsert_member',
            expectedRevision: 0,
            payloadJson: JSON.stringify({ member: friendMember, deleted: false }),
            status: 'pending',
            retryCount: 0,
            nextRetryAt: now,
            lastError: null,
            createdAt: now,
            updatedAt: now,
          });
        }
      },
    );

    return { group, ownerMember, invite, mutationId };
  }

  async saveGroupUpdate(
    group: GroupRecord,
    actorUserId: string,
    actorMemberId: string | null,
    deleted = false,
  ): Promise<void> {
    await this.init();
    const expectedRevision = group.revision;
    const now = new Date().toISOString();
    const updated: GroupRecord = {
      ...group,
      revision: group.revision + 1,
      updatedAt: now,
      deletedAt: deleted ? group.deletedAt ?? now : null,
    };

    await this.db.transaction(
      'rw',
      [this.db.groups, this.db.activity_logs, this.db.sync_outbox],
      async () => {
        await this.db.groups.put(updated);
        await this.db.activity_logs.put({
          id: generateUuid(),
          groupId: updated.id,
          actorUserId,
          actorMemberId,
          action: deleted ? 'group_deleted' : 'group_updated',
          entityType: 'group',
          entityId: updated.id,
          payload: { name: updated.name, type: updated.type, currency: updated.currency },
          createdAt: now,
        });
        await this.db.sync_outbox.put({
          mutationId: generateUuid(),
          entityType: 'group',
          entityId: updated.id,
          groupId: updated.id,
          operation: 'update_group',
          expectedRevision,
          payloadJson: JSON.stringify({ group: updated, deleted }),
          status: 'pending',
          retryCount: 0,
          nextRetryAt: now,
          lastError: null,
          createdAt: now,
          updatedAt: now,
        });
      },
    );
  }

  async saveInviteRotation(
    invite: GroupInviteRecord,
    actorUserId: string,
    actorMemberId: string | null,
    revokePrevious = true,
  ): Promise<void> {
    await this.init();
    const now = new Date().toISOString();
    await this.db.transaction(
      'rw',
      [this.db.group_invites, this.db.activity_logs, this.db.sync_outbox],
      async () => {
        if (revokePrevious) {
          const existing = await this.db.group_invites
            .where('groupId')
            .equals(invite.groupId)
            .toArray();
          for (const row of existing) {
            if (row.revokedAt === null) {
              await this.db.group_invites.update(row.id, { revokedAt: now });
            }
          }
        }
        await this.db.group_invites.put(invite);
        await this.db.activity_logs.put({
          id: generateUuid(),
          groupId: invite.groupId,
          actorUserId,
          actorMemberId,
          action: 'invite_rotated',
          entityType: 'invite',
          entityId: invite.id,
          payload: { code_hint: invite.codeHint, expires_at: invite.expiresAt },
          createdAt: now,
        });
        await this.db.sync_outbox.put({
          mutationId: generateUuid(),
          entityType: 'invite',
          entityId: invite.id,
          groupId: invite.groupId,
          operation: 'rotate_invite',
          expectedRevision: 0,
          payloadJson: JSON.stringify({ invite, revokePrevious }),
          status: 'pending',
          retryCount: 0,
          nextRetryAt: now,
          lastError: null,
          createdAt: now,
          updatedAt: now,
        });
      },
    );
  }

  async revokeGroupInvitesLocal(
    groupId: string,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void> {
    await this.init();
    const now = new Date().toISOString();
    await this.db.transaction(
      'rw',
      [this.db.group_invites, this.db.activity_logs, this.db.sync_outbox],
      async () => {
        const existing = await this.db.group_invites.where('groupId').equals(groupId).toArray();
        for (const row of existing) {
          if (row.revokedAt === null) {
            await this.db.group_invites.update(row.id, { revokedAt: now });
          }
        }
        await this.db.activity_logs.put({
          id: generateUuid(),
          groupId,
          actorUserId,
          actorMemberId,
          action: 'invites_revoked',
          entityType: 'invite',
          entityId: groupId,
          payload: {},
          createdAt: now,
        });
        await this.db.sync_outbox.put({
          mutationId: generateUuid(),
          entityType: 'invite',
          entityId: groupId,
          groupId,
          operation: 'revoke_invites',
          expectedRevision: 0,
          payloadJson: JSON.stringify({ groupId }),
          status: 'pending',
          retryCount: 0,
          nextRetryAt: now,
          lastError: null,
          createdAt: now,
          updatedAt: now,
        });
      },
    );
  }

  async upsertMemberLocal(
    member: GroupMemberRecord,
    isNew: boolean,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void> {
    await this.init();
    const now = new Date().toISOString();
    const expectedRevision = isNew ? 0 : member.revision;
    const nextMember: GroupMemberRecord = {
      ...member,
      revision: isNew ? 1 : member.revision + 1,
      createdAt: isNew ? now : member.createdAt,
      updatedAt: now,
    };

    await this.db.transaction(
      'rw',
      [this.db.group_members, this.db.activity_logs, this.db.sync_outbox],
      async () => {
        await this.db.group_members.put(nextMember);
        await this.db.activity_logs.put({
          id: generateUuid(),
          groupId: nextMember.groupId,
          actorUserId,
          actorMemberId,
          action:
            nextMember.deletedAt || nextMember.status === 'removed'
              ? 'member_removed'
              : isNew
                ? 'member_added'
                : 'member_updated',
          entityType: 'member',
          entityId: nextMember.id,
          payload: { display_name: nextMember.displayName, role: nextMember.role },
          createdAt: now,
        });
        await this.db.sync_outbox.put({
          mutationId: generateUuid(),
          entityType: 'member',
          entityId: nextMember.id,
          groupId: nextMember.groupId,
          operation: 'upsert_member',
          expectedRevision,
          payloadJson: JSON.stringify({
            member: nextMember,
            deleted: nextMember.deletedAt !== null || nextMember.status === 'removed',
          }),
          status: 'pending',
          retryCount: 0,
          nextRetryAt: now,
          lastError: null,
          createdAt: now,
          updatedAt: now,
        });
      },
    );
  }

  async upsertExpenseLocal(
    bundle: ExpenseBundle,
    isNew: boolean,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void> {
    await this.init();
    const now = new Date().toISOString();
    const expectedRevision = isNew ? 0 : bundle.expense.revision;
    const nextExpense: ExpenseRecord = {
      ...bundle.expense,
      revision: isNew ? 1 : bundle.expense.revision + 1,
      createdAt: isNew ? now : bundle.expense.createdAt,
      updatedAt: now,
    };

    await this.db.transaction(
      'rw',
      [
        this.db.expenses,
        this.db.expense_payers,
        this.db.expense_splits,
        this.db.activity_logs,
        this.db.sync_outbox,
      ],
      async () => {
        await this.db.expenses.put(nextExpense);
        await this.db.expense_payers.where('expenseId').equals(nextExpense.id).delete();
        await this.db.expense_payers.bulkPut(bundle.payers);
        await this.db.expense_splits.where('expenseId').equals(nextExpense.id).delete();
        await this.db.expense_splits.bulkPut(bundle.splits);

        await this.db.activity_logs.put({
          id: generateUuid(),
          groupId: nextExpense.groupId,
          actorUserId,
          actorMemberId,
          action: isNew ? 'expense_created' : 'expense_updated',
          entityType: 'expense',
          entityId: nextExpense.id,
          payload: {
            description: nextExpense.description,
            amount_minor: nextExpense.amountMinor,
            currency: nextExpense.currency,
            revision: nextExpense.revision,
          },
          createdAt: now,
        });

        await this.db.sync_outbox.put({
          mutationId: generateUuid(),
          entityType: 'expense',
          entityId: nextExpense.id,
          groupId: nextExpense.groupId,
          operation: 'upsert_expense',
          expectedRevision,
          payloadJson: JSON.stringify({
            expense: nextExpense,
            payers: bundle.payers,
            splits: bundle.splits,
            deleted: false,
          }),
          status: 'pending',
          retryCount: 0,
          nextRetryAt: now,
          lastError: null,
          createdAt: now,
          updatedAt: now,
        });
      },
    );
  }

  async softDeleteExpenseLocal(
    expenseId: string,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void> {
    const existing = await this.getExpense(expenseId);
    if (!existing) return;

    const now = new Date().toISOString();
    const expectedRevision = existing.expense.revision;
    const deletedExpense: ExpenseRecord = {
      ...existing.expense,
      revision: existing.expense.revision + 1,
      updatedAt: now,
      deletedAt: now,
    };

    await this.db.transaction(
      'rw',
      [this.db.expenses, this.db.activity_logs, this.db.sync_outbox],
      async () => {
        await this.db.expenses.put(deletedExpense);
        await this.db.activity_logs.put({
          id: generateUuid(),
          groupId: deletedExpense.groupId,
          actorUserId,
          actorMemberId,
          action: 'expense_deleted',
          entityType: 'expense',
          entityId: expenseId,
          payload: {
            description: deletedExpense.description,
            amount_minor: deletedExpense.amountMinor,
            currency: deletedExpense.currency,
            revision: deletedExpense.revision,
          },
          createdAt: now,
        });
        await this.db.sync_outbox.put({
          mutationId: generateUuid(),
          entityType: 'expense',
          entityId: expenseId,
          groupId: deletedExpense.groupId,
          operation: 'upsert_expense',
          expectedRevision,
          payloadJson: JSON.stringify({
            expense: deletedExpense,
            payers: existing.payers,
            splits: existing.splits,
            deleted: true,
          }),
          status: 'pending',
          retryCount: 0,
          nextRetryAt: now,
          lastError: null,
          createdAt: now,
          updatedAt: now,
        });
      },
    );
  }

  async upsertSettlementLocal(
    settlement: SettlementRecord,
    isNew: boolean,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void> {
    await this.init();
    const now = new Date().toISOString();
    const expectedRevision = isNew ? 0 : settlement.revision;
    const nextSettlement: SettlementRecord = {
      ...settlement,
      revision: isNew ? 1 : settlement.revision + 1,
      createdAt: isNew ? now : settlement.createdAt,
      updatedAt: now,
    };

    await this.db.transaction(
      'rw',
      [this.db.settlements, this.db.activity_logs, this.db.sync_outbox],
      async () => {
        await this.db.settlements.put(nextSettlement);
        await this.db.activity_logs.put({
          id: generateUuid(),
          groupId: nextSettlement.groupId,
          actorUserId,
          actorMemberId,
          action: 'settlement_recorded',
          entityType: 'settlement',
          entityId: nextSettlement.id,
          payload: {
            from_member_id: nextSettlement.fromMemberId,
            to_member_id: nextSettlement.toMemberId,
            amount_minor: nextSettlement.amountMinor,
            currency: nextSettlement.currency,
          },
          createdAt: now,
        });
        await this.db.sync_outbox.put({
          mutationId: generateUuid(),
          entityType: 'settlement',
          entityId: nextSettlement.id,
          groupId: nextSettlement.groupId,
          operation: 'upsert_settlement',
          expectedRevision,
          payloadJson: JSON.stringify({ settlement: nextSettlement, deleted: false }),
          status: 'pending',
          retryCount: 0,
          nextRetryAt: now,
          lastError: null,
          createdAt: now,
          updatedAt: now,
        });
      },
    );
  }

  async softDeleteSettlementLocal(
    settlementId: string,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void> {
    await this.init();
    const existing = await this.db.settlements.get(settlementId);
    if (!existing) return;

    const now = new Date().toISOString();
    const expectedRevision = existing.revision;
    const nextSettlement: SettlementRecord = {
      ...existing,
      revision: existing.revision + 1,
      updatedAt: now,
      deletedAt: now,
    };

    await this.db.transaction(
      'rw',
      [this.db.settlements, this.db.activity_logs, this.db.sync_outbox],
      async () => {
        await this.db.settlements.put(nextSettlement);
        await this.db.activity_logs.put({
          id: generateUuid(),
          groupId: nextSettlement.groupId,
          actorUserId,
          actorMemberId,
          action: 'settlement_deleted',
          entityType: 'settlement',
          entityId: settlementId,
          payload: {
            amount_minor: nextSettlement.amountMinor,
            currency: nextSettlement.currency,
          },
          createdAt: now,
        });
        await this.db.sync_outbox.put({
          mutationId: generateUuid(),
          entityType: 'settlement',
          entityId: settlementId,
          groupId: nextSettlement.groupId,
          operation: 'upsert_settlement',
          expectedRevision,
          payloadJson: JSON.stringify({ settlement: nextSettlement, deleted: true }),
          status: 'pending',
          retryCount: 0,
          nextRetryAt: now,
          lastError: null,
          createdAt: now,
          updatedAt: now,
        });
      },
    );
  }

  async listOutbox(statuses?: OutboxStatus[]): Promise<SyncOutboxRecord[]> {
    await this.init();
    const rows = await this.db.sync_outbox.toArray();
    const filtered =
      statuses && statuses.length > 0 ? rows.filter((r) => statuses.includes(r.status)) : rows;
    return filtered.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async updateOutboxItem(mutationId: string, patch: Partial<SyncOutboxRecord>): Promise<void> {
    await this.init();
    await this.db.sync_outbox.update(mutationId, {
      ...patch,
      updatedAt: patch.updatedAt ?? new Date().toISOString(),
    });
  }

  async removeOutboxItem(mutationId: string): Promise<void> {
    await this.init();
    await this.db.sync_outbox.delete(mutationId);
  }

  async replaceLocalGroupFromServer(group: GroupRecord): Promise<void> {
    await this.init();
    await this.db.groups.put(group);
  }

  async replaceLocalMemberFromServer(member: GroupMemberRecord): Promise<void> {
    await this.init();
    await this.db.group_members.put(member);
  }

  async replaceLocalExpenseFromServer(bundle: ExpenseBundle): Promise<void> {
    await this.init();
    await this.db.transaction(
      'rw',
      [this.db.expenses, this.db.expense_payers, this.db.expense_splits],
      async () => {
        await this.db.expenses.put(bundle.expense);
        await this.db.expense_payers.where('expenseId').equals(bundle.expense.id).delete();
        await this.db.expense_payers.bulkPut(bundle.payers);
        await this.db.expense_splits.where('expenseId').equals(bundle.expense.id).delete();
        await this.db.expense_splits.bulkPut(bundle.splits);
      },
    );
  }

  async replaceLocalSettlementFromServer(settlement: SettlementRecord): Promise<void> {
    await this.init();
    await this.db.settlements.put(settlement);
  }

  async applyAuthoritativeGroupDelta(delta: RemoteGroupDelta): Promise<void> {
    await this.init();
    const pendingItems = await this.listOutbox(['pending', 'in_flight', 'conflict']);
    const pendingEntityIds = new Set(pendingItems.map((i) => i.entityId));

    await this.db.transaction(
      'rw',
      [
        this.db.groups,
        this.db.group_members,
        this.db.expenses,
        this.db.expense_payers,
        this.db.expense_splits,
        this.db.settlements,
        this.db.group_invites,
        this.db.activity_logs,
      ],
      async () => {
        if (delta.group && !pendingEntityIds.has(delta.group.id)) {
          await this.db.groups.put(delta.group);
        }

        for (const m of delta.members) {
          if (pendingEntityIds.has(m.id)) continue;
          await this.db.group_members.put(m);
        }

        for (const bundle of delta.expenses) {
          if (pendingEntityIds.has(bundle.expense.id)) continue;
          await this.db.expenses.put(bundle.expense);
          await this.db.expense_payers.where('expenseId').equals(bundle.expense.id).delete();
          await this.db.expense_payers.bulkPut(bundle.payers);
          await this.db.expense_splits.where('expenseId').equals(bundle.expense.id).delete();
          await this.db.expense_splits.bulkPut(bundle.splits);
        }

        for (const s of delta.settlements) {
          if (pendingEntityIds.has(s.id)) continue;
          await this.db.settlements.put(s);
        }

        for (const inv of delta.invites) {
          const existing = await this.db.group_invites.get(inv.id);
          await this.db.group_invites.put({
            ...inv,
            rawTokenLocal: existing?.rawTokenLocal ?? inv.rawTokenLocal,
          });
        }

        for (const log of delta.activityLogs) {
          const existingLog = await this.db.activity_logs.get(log.id);
          if (!existingLog) {
            await this.db.activity_logs.put(log);
          }
        }
      },
    );
  }

  async applyRemoteJoinedGroup(group: GroupRecord, member: GroupMemberRecord): Promise<void> {
    await this.init();
    await this.db.transaction('rw', [this.db.groups, this.db.group_members], async () => {
      await this.db.groups.put(group);
      await this.db.group_members.put(member);
    });
  }

  async getAllDataForBackup(): Promise<BackupDataPayload> {
    await this.init();
    const [groups, members, expenses, payers, splits, settlements, activityLogs, invites] =
      await Promise.all([
        this.db.groups.toArray(),
        this.db.group_members.toArray(),
        this.db.expenses.toArray(),
        this.db.expense_payers.toArray(),
        this.db.expense_splits.toArray(),
        this.db.settlements.toArray(),
        this.db.activity_logs.toArray(),
        this.db.group_invites.toArray(),
      ]);

    const payersMap = new Map<string, ExpensePayerRecord[]>();
    for (const p of payers) {
      const list = payersMap.get(p.expenseId) ?? [];
      list.push(p);
      payersMap.set(p.expenseId, list);
    }

    const splitsMap = new Map<string, ExpenseSplitRecord[]>();
    for (const s of splits) {
      const list = splitsMap.get(s.expenseId) ?? [];
      list.push(s);
      splitsMap.set(s.expenseId, list);
    }

    return {
      groups,
      members,
      expenses: expenses.map((expense) => ({
        expense,
        payers: payersMap.get(expense.id) ?? [],
        splits: splitsMap.get(expense.id) ?? [],
      })),
      settlements,
      activityLogs: activityLogs.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      invites,
    };
  }

  async applyBackupImport(plan: BackupImportPlan): Promise<void> {
    await this.init();
    await this.db.transaction(
      'rw',
      [
        this.db.groups,
        this.db.group_members,
        this.db.expenses,
        this.db.expense_payers,
        this.db.expense_splits,
        this.db.settlements,
        this.db.group_invites,
        this.db.activity_logs,
      ],
      async () => {
        if (plan.groupsToUpsert.length > 0) await this.db.groups.bulkPut(plan.groupsToUpsert);
        if (plan.membersToUpsert.length > 0)
          await this.db.group_members.bulkPut(plan.membersToUpsert);
        for (const b of plan.expensesToUpsert) {
          await this.db.expenses.put(b.expense);
          await this.db.expense_payers.where('expenseId').equals(b.expense.id).delete();
          await this.db.expense_payers.bulkPut(b.payers);
          await this.db.expense_splits.where('expenseId').equals(b.expense.id).delete();
          await this.db.expense_splits.bulkPut(b.splits);
        }
        if (plan.settlementsToUpsert.length > 0) {
          await this.db.settlements.bulkPut(plan.settlementsToUpsert);
        }
        for (const inv of plan.invitesToUpsert) {
          const existing = await this.db.group_invites.get(inv.id);
          if (!existing) {
            await this.db.group_invites.put(inv);
          }
        }
        for (const log of plan.activityLogsToInsert) {
          const existing = await this.db.activity_logs.get(log.id);
          if (!existing) {
            await this.db.activity_logs.put(log);
          }
        }
      },
    );
  }
}

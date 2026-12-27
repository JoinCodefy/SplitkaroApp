import type {
  ActivityLogRecord,
  ExpenseBundle,
  GroupInviteRecord,
  GroupMemberRecord,
  GroupRecord,
  GroupSnapshot,
  OutboxStatus,
  SettlementRecord,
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

const STORAGE_KEY = 'splitkaro_fallback_store_v1';

interface SerializedStore {
  metadata: [string, string][];
  groups: GroupRecord[];
  invites: GroupInviteRecord[];
  members: GroupMemberRecord[];
  expenses: ExpenseBundle[];
  settlements: SettlementRecord[];
  activityLogs: ActivityLogRecord[];
  outbox: SyncOutboxRecord[];
}

/**
 * Fallback LocalRepository used when IndexedDB is unavailable or blocked
 * (e.g., SSR, private/incognito restrictions, or embedded in-app webviews).
 * Persists snapshots to localStorage when available.
 */
export class InMemoryRepository implements LocalRepository {
  private metadata = new Map<string, string>();
  private groups = new Map<string, GroupRecord>();
  private invites = new Map<string, GroupInviteRecord>();
  private members = new Map<string, GroupMemberRecord>();
  private expenses = new Map<string, ExpenseBundle>();
  private settlements = new Map<string, SettlementRecord>();
  private activityLogs = new Map<string, ActivityLogRecord>();
  private outbox = new Map<string, SyncOutboxRecord>();
  private initialized = false;

  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as SerializedStore;
          for (const [k, v] of parsed.metadata ?? []) this.metadata.set(k, v);
          for (const g of parsed.groups ?? []) this.groups.set(g.id, g);
          for (const i of parsed.invites ?? []) this.invites.set(i.id, i);
          for (const m of parsed.members ?? []) this.members.set(m.id, m);
          for (const e of parsed.expenses ?? []) this.expenses.set(e.expense.id, e);
          for (const s of parsed.settlements ?? []) this.settlements.set(s.id, s);
          for (const a of parsed.activityLogs ?? []) this.activityLogs.set(a.id, a);
          for (const o of parsed.outbox ?? []) this.outbox.set(o.mutationId, o);
        }
      }
    } catch {
      // Ignore storage access errors in restricted frames
    }
  }

  private persist(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const payload: SerializedStore = {
          metadata: Array.from(this.metadata.entries()),
          groups: Array.from(this.groups.values()),
          invites: Array.from(this.invites.values()),
          members: Array.from(this.members.values()),
          expenses: Array.from(this.expenses.values()),
          settlements: Array.from(this.settlements.values()),
          activityLogs: Array.from(this.activityLogs.values()),
          outbox: Array.from(this.outbox.values()),
        };
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      }
    } catch {
      // Ignore quota/security errors
    }
  }

  async getSchemaVersion(): Promise<number> {
    return 3;
  }

  async getMetadata(key: string): Promise<string | null> {
    await this.init();
    return this.metadata.get(key) ?? null;
  }

  async setMetadata(key: string, value: string): Promise<void> {
    await this.init();
    this.metadata.set(key, value);
    this.persist();
  }

  async listGroups(includeDeleted = false): Promise<GroupRecord[]> {
    await this.init();
    const list = Array.from(this.groups.values()).filter(
      (g) => includeDeleted || g.deletedAt === null,
    );
    return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getGroup(groupId: string): Promise<GroupRecord | null> {
    await this.init();
    return this.groups.get(groupId) ?? null;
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
    return Array.from(this.members.values())
      .filter(
        (m) =>
          m.groupId === groupId &&
          m.deletedAt === null &&
          (includeRemoved || m.status === 'active'),
      )
      .map((m) => ({ ...m, memberCount: Math.max(1, m.memberCount ?? 1) }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async listAllMembers(): Promise<GroupMemberRecord[]> {
    await this.init();
    return Array.from(this.members.values())
      .filter((m) => m.deletedAt === null)
      .map((m) => ({ ...m, memberCount: Math.max(1, m.memberCount ?? 1) }));
  }

  async listExpenses(groupId: string, includeDeleted = false): Promise<ExpenseBundle[]> {
    await this.init();
    return Array.from(this.expenses.values())
      .filter(
        (b) =>
          b.expense.groupId === groupId &&
          (includeDeleted || b.expense.deletedAt === null),
      )
      .sort(
        (a, b) =>
          b.expense.expenseDate.localeCompare(a.expense.expenseDate) ||
          b.expense.createdAt.localeCompare(a.expense.createdAt),
      );
  }

  async getExpense(expenseId: string): Promise<ExpenseBundle | null> {
    await this.init();
    return this.expenses.get(expenseId) ?? null;
  }

  async listSettlements(groupId: string, includeDeleted = false): Promise<SettlementRecord[]> {
    await this.init();
    return Array.from(this.settlements.values())
      .filter((s) => s.groupId === groupId && (includeDeleted || s.deletedAt === null))
      .sort((a, b) => b.settledAt.localeCompare(a.settledAt));
  }

  async listInvites(groupId: string): Promise<GroupInviteRecord[]> {
    await this.init();
    return Array.from(this.invites.values())
      .filter((i) => i.groupId === groupId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async listActivityLogs(groupId?: string, limit = 100): Promise<ActivityLogRecord[]> {
    await this.init();
    const list = Array.from(this.activityLogs.values()).filter(
      (l) => !groupId || l.groupId === groupId,
    );
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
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
      groupId: group.id,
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
      groupId: group.id,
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
    this.groups.set(group.id, group);
    this.members.set(ownerMember.id, ownerMember);
    this.invites.set(invite.id, invite);

    const logId = generateUuid();
    this.activityLogs.set(logId, {
      id: logId,
      groupId: group.id,
      actorUserId: input.ownerUserId,
      actorMemberId: ownerMember.id,
      action: 'group_created',
      entityType: 'group',
      entityId: group.id,
      payload: { name: group.name, currency: group.currency, type: group.type },
      createdAt: now,
    });

    this.outbox.set(mutationId, {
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

    for (const f of input.initialFriendNames) {
      const cleanName = f.displayName.trim();
      if (!cleanName) continue;
      const friend: GroupMemberRecord = {
        id: f.memberId,
        groupId: group.id,
        userId: null,
        displayName: cleanName,
        memberCount: Math.max(1, f.memberCount ?? 1),
        role: 'member',
        status: 'active',
        revision: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      this.members.set(friend.id, friend);
      const mid = generateUuid();
      this.outbox.set(mid, {
        mutationId: mid,
        entityType: 'member',
        entityId: friend.id,
        groupId: group.id,
        operation: 'upsert_member',
        expectedRevision: 0,
        payloadJson: JSON.stringify({ member: friend, deleted: false }),
        status: 'pending',
        retryCount: 0,
        nextRetryAt: now,
        lastError: null,
        createdAt: now,
        updatedAt: now,
      });
    }

    this.persist();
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
    this.groups.set(updated.id, updated);

    const logId = generateUuid();
    this.activityLogs.set(logId, {
      id: logId,
      groupId: updated.id,
      actorUserId,
      actorMemberId,
      action: deleted ? 'group_deleted' : 'group_updated',
      entityType: 'group',
      entityId: updated.id,
      payload: { name: updated.name, type: updated.type, currency: updated.currency },
      createdAt: now,
    });

    const mid = generateUuid();
    this.outbox.set(mid, {
      mutationId: mid,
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
    this.persist();
  }

  async saveInviteRotation(
    invite: GroupInviteRecord,
    actorUserId: string,
    actorMemberId: string | null,
    revokePrevious = true,
  ): Promise<void> {
    await this.init();
    const now = new Date().toISOString();
    if (revokePrevious) {
      for (const [id, existing] of this.invites.entries()) {
        if (existing.groupId === invite.groupId && existing.revokedAt === null) {
          this.invites.set(id, { ...existing, revokedAt: now });
        }
      }
    }
    this.invites.set(invite.id, invite);
    const logId = generateUuid();
    this.activityLogs.set(logId, {
      id: logId,
      groupId: invite.groupId,
      actorUserId,
      actorMemberId,
      action: 'invite_rotated',
      entityType: 'invite',
      entityId: invite.id,
      payload: { code_hint: invite.codeHint, expires_at: invite.expiresAt },
      createdAt: now,
    });
    const mid = generateUuid();
    this.outbox.set(mid, {
      mutationId: mid,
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
    this.persist();
  }

  async revokeGroupInvitesLocal(
    groupId: string,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void> {
    await this.init();
    const now = new Date().toISOString();
    for (const [id, existing] of this.invites.entries()) {
      if (existing.groupId === groupId && existing.revokedAt === null) {
        this.invites.set(id, { ...existing, revokedAt: now });
      }
    }
    const logId = generateUuid();
    this.activityLogs.set(logId, {
      id: logId,
      groupId,
      actorUserId,
      actorMemberId,
      action: 'invites_revoked',
      entityType: 'invite',
      entityId: groupId,
      payload: {},
      createdAt: now,
    });
    const mid = generateUuid();
    this.outbox.set(mid, {
      mutationId: mid,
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
    this.persist();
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
    this.members.set(nextMember.id, nextMember);
    const logId = generateUuid();
    this.activityLogs.set(logId, {
      id: logId,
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
    const mid = generateUuid();
    this.outbox.set(mid, {
      mutationId: mid,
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
    this.persist();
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
    const nextBundle: ExpenseBundle = {
      expense: {
        ...bundle.expense,
        revision: isNew ? 1 : bundle.expense.revision + 1,
        createdAt: isNew ? now : bundle.expense.createdAt,
        updatedAt: now,
      },
      payers: bundle.payers,
      splits: bundle.splits,
    };
    this.expenses.set(nextBundle.expense.id, nextBundle);

    const logId = generateUuid();
    this.activityLogs.set(logId, {
      id: logId,
      groupId: nextBundle.expense.groupId,
      actorUserId,
      actorMemberId,
      action: isNew ? 'expense_created' : 'expense_updated',
      entityType: 'expense',
      entityId: nextBundle.expense.id,
      payload: {
        description: nextBundle.expense.description,
        amount_minor: nextBundle.expense.amountMinor,
        currency: nextBundle.expense.currency,
        revision: nextBundle.expense.revision,
      },
      createdAt: now,
    });
    const mid = generateUuid();
    this.outbox.set(mid, {
      mutationId: mid,
      entityType: 'expense',
      entityId: nextBundle.expense.id,
      groupId: nextBundle.expense.groupId,
      operation: 'upsert_expense',
      expectedRevision,
      payloadJson: JSON.stringify({ ...nextBundle, deleted: false }),
      status: 'pending',
      retryCount: 0,
      nextRetryAt: now,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    });
    this.persist();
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
    const updated: ExpenseBundle = {
      ...existing,
      expense: {
        ...existing.expense,
        revision: existing.expense.revision + 1,
        updatedAt: now,
        deletedAt: now,
      },
    };
    this.expenses.set(expenseId, updated);
    const logId = generateUuid();
    this.activityLogs.set(logId, {
      id: logId,
      groupId: updated.expense.groupId,
      actorUserId,
      actorMemberId,
      action: 'expense_deleted',
      entityType: 'expense',
      entityId: expenseId,
      payload: {
        description: updated.expense.description,
        amount_minor: updated.expense.amountMinor,
        currency: updated.expense.currency,
        revision: updated.expense.revision,
      },
      createdAt: now,
    });
    const mid = generateUuid();
    this.outbox.set(mid, {
      mutationId: mid,
      entityType: 'expense',
      entityId: expenseId,
      groupId: updated.expense.groupId,
      operation: 'upsert_expense',
      expectedRevision,
      payloadJson: JSON.stringify({ ...updated, deleted: true }),
      status: 'pending',
      retryCount: 0,
      nextRetryAt: now,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    });
    this.persist();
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
    this.settlements.set(nextSettlement.id, nextSettlement);
    const logId = generateUuid();
    this.activityLogs.set(logId, {
      id: logId,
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
    const mid = generateUuid();
    this.outbox.set(mid, {
      mutationId: mid,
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
    this.persist();
  }

  async softDeleteSettlementLocal(
    settlementId: string,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void> {
    await this.init();
    const existing = this.settlements.get(settlementId);
    if (!existing) return;
    const now = new Date().toISOString();
    const expectedRevision = existing.revision;
    const updated: SettlementRecord = {
      ...existing,
      revision: existing.revision + 1,
      updatedAt: now,
      deletedAt: now,
    };
    this.settlements.set(settlementId, updated);
    const logId = generateUuid();
    this.activityLogs.set(logId, {
      id: logId,
      groupId: updated.groupId,
      actorUserId,
      actorMemberId,
      action: 'settlement_deleted',
      entityType: 'settlement',
      entityId: settlementId,
      payload: { amount_minor: updated.amountMinor, currency: updated.currency },
      createdAt: now,
    });
    const mid = generateUuid();
    this.outbox.set(mid, {
      mutationId: mid,
      entityType: 'settlement',
      entityId: settlementId,
      groupId: updated.groupId,
      operation: 'upsert_settlement',
      expectedRevision,
      payloadJson: JSON.stringify({ settlement: updated, deleted: true }),
      status: 'pending',
      retryCount: 0,
      nextRetryAt: now,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    });
    this.persist();
  }

  async listOutbox(statuses?: OutboxStatus[]): Promise<SyncOutboxRecord[]> {
    await this.init();
    const list = Array.from(this.outbox.values()).filter(
      (o) => !statuses || statuses.length === 0 || statuses.includes(o.status),
    );
    return list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async updateOutboxItem(mutationId: string, patch: Partial<SyncOutboxRecord>): Promise<void> {
    await this.init();
    const cur = this.outbox.get(mutationId);
    if (!cur) return;
    this.outbox.set(mutationId, {
      ...cur,
      ...patch,
      updatedAt: patch.updatedAt ?? new Date().toISOString(),
    });
    this.persist();
  }

  async removeOutboxItem(mutationId: string): Promise<void> {
    await this.init();
    this.outbox.delete(mutationId);
    this.persist();
  }

  async applyAuthoritativeGroupDelta(delta: RemoteGroupDelta): Promise<void> {
    await this.init();
    const pendingEntityIds = new Set(
      (await this.listOutbox(['pending', 'in_flight', 'conflict'])).map((o) => o.entityId),
    );

    if (delta.group && !pendingEntityIds.has(delta.group.id)) {
      this.groups.set(delta.group.id, delta.group);
    }
    for (const m of delta.members) {
      if (!pendingEntityIds.has(m.id)) this.members.set(m.id, m);
    }
    for (const b of delta.expenses) {
      if (!pendingEntityIds.has(b.expense.id)) this.expenses.set(b.expense.id, b);
    }
    for (const s of delta.settlements) {
      if (!pendingEntityIds.has(s.id)) this.settlements.set(s.id, s);
    }
    for (const inv of delta.invites) {
      const existing = this.invites.get(inv.id);
      this.invites.set(inv.id, {
        ...inv,
        rawTokenLocal: existing?.rawTokenLocal ?? inv.rawTokenLocal,
      });
    }
    for (const log of delta.activityLogs) {
      if (!this.activityLogs.has(log.id)) this.activityLogs.set(log.id, log);
    }
    this.persist();
  }

  async applyRemoteJoinedGroup(group: GroupRecord, member: GroupMemberRecord): Promise<void> {
    await this.init();
    this.groups.set(group.id, group);
    this.members.set(member.id, member);
    this.persist();
  }

  async replaceLocalGroupFromServer(group: GroupRecord): Promise<void> {
    await this.init();
    this.groups.set(group.id, group);
    this.persist();
  }

  async replaceLocalMemberFromServer(member: GroupMemberRecord): Promise<void> {
    await this.init();
    this.members.set(member.id, member);
    this.persist();
  }

  async replaceLocalExpenseFromServer(bundle: ExpenseBundle): Promise<void> {
    await this.init();
    this.expenses.set(bundle.expense.id, bundle);
    this.persist();
  }

  async replaceLocalSettlementFromServer(settlement: SettlementRecord): Promise<void> {
    await this.init();
    this.settlements.set(settlement.id, settlement);
    this.persist();
  }

  async getAllDataForBackup(): Promise<BackupDataPayload> {
    await this.init();
    return {
      groups: Array.from(this.groups.values()),
      members: Array.from(this.members.values()),
      expenses: Array.from(this.expenses.values()),
      settlements: Array.from(this.settlements.values()),
      activityLogs: Array.from(this.activityLogs.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
      invites: Array.from(this.invites.values()),
    };
  }

  async applyBackupImport(plan: BackupImportPlan): Promise<void> {
    await this.init();
    for (const g of plan.groupsToUpsert) this.groups.set(g.id, g);
    for (const m of plan.membersToUpsert) this.members.set(m.id, m);
    for (const b of plan.expensesToUpsert) this.expenses.set(b.expense.id, b);
    for (const s of plan.settlementsToUpsert) this.settlements.set(s.id, s);
    for (const inv of plan.invitesToUpsert) {
      if (!this.invites.has(inv.id)) this.invites.set(inv.id, inv);
    }
    for (const log of plan.activityLogsToInsert) {
      if (!this.activityLogs.has(log.id)) this.activityLogs.set(log.id, log);
    }
    this.persist();
  }
}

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
  GroupSnapshot,
  GroupType,
  MemberRole,
  MemberStatus,
  OutboxOperation,
  OutboxStatus,
  SettlementRecord,
  SplitMethod,
  SyncEntityType,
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
import { SQLITE_MIGRATIONS } from './migrations';

export type SqlBindParam = string | number | null;

export interface SqlDriver {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, params?: SqlBindParam[]): Promise<{ changes: number }>;
  getAllAsync<T>(source: string, params?: SqlBindParam[]): Promise<T[]>;
  getFirstAsync<T>(source: string, params?: SqlBindParam[]): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

interface GroupRow {
  id: string;
  name: string;
  type: string;
  currency: string;
  owner_user_id: string;
  allow_member_edit_all: number;
  revision: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface InviteRow {
  id: string;
  group_id: string;
  token_hash: string;
  raw_token_local: string | null;
  code_hint: string;
  created_by_user_id: string;
  expires_at: string;
  revoked_at: string | null;
  max_uses: number;
  use_count: number;
  created_at: string;
}

interface MemberRow {
  id: string;
  group_id: string;
  user_id: string | null;
  display_name: string;
  member_count?: number;
  role: string;
  status: string;
  revision: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface ExpenseRow {
  id: string;
  group_id: string;
  description: string;
  amount_minor: number;
  currency: string;
  paid_by_member_id: string;
  created_by_user_id: string;
  category: string;
  expense_date: string;
  notes: string;
  receipt_ref: string | null;
  split_method: string;
  revision: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface ExpensePayerRow {
  id: string;
  expense_id: string;
  group_id: string;
  member_id: string;
  amount_minor: number;
}

interface ExpenseSplitRow {
  id: string;
  expense_id: string;
  group_id: string;
  member_id: string;
  owed_minor: number;
  share_value: number;
  included: number;
}

interface SettlementRow {
  id: string;
  group_id: string;
  from_member_id: string;
  to_member_id: string;
  amount_minor: number;
  currency: string;
  settled_at: string;
  notes: string;
  created_by_user_id: string;
  revision: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface ActivityRow {
  id: string;
  group_id: string;
  actor_user_id: string;
  actor_member_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  payload_json: string;
  created_at: string;
}

interface OutboxRow {
  mutation_id: string;
  entity_type: string;
  entity_id: string;
  group_id: string;
  operation: string;
  payload_json: string;
  expected_revision: number;
  status: string;
  retry_count: number;
  next_retry_at: string;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

function mapGroup(row: GroupRow): GroupRecord {
  return {
    id: row.id,
    name: row.name,
    type: row.type as GroupType,
    currency: row.currency as CurrencyCode,
    ownerUserId: row.owner_user_id,
    allowMemberEditAll: row.allow_member_edit_all === 1,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

function mapInvite(row: InviteRow): GroupInviteRecord {
  return {
    id: row.id,
    groupId: row.group_id,
    tokenHash: row.token_hash,
    rawTokenLocal: row.raw_token_local,
    codeHint: row.code_hint,
    createdByUserId: row.created_by_user_id,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    maxUses: row.max_uses,
    useCount: row.use_count,
    createdAt: row.created_at,
  };
}

function mapMember(row: MemberRow): GroupMemberRecord {
  return {
    id: row.id,
    groupId: row.group_id,
    userId: row.user_id,
    displayName: row.display_name,
    memberCount: Math.max(1, Number(row.member_count ?? 1)),
    role: row.role as MemberRole,
    status: row.status as MemberStatus,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

function mapExpense(row: ExpenseRow): ExpenseRecord {
  return {
    id: row.id,
    groupId: row.group_id,
    description: row.description,
    amountMinor: row.amount_minor,
    currency: row.currency as CurrencyCode,
    paidByMemberId: row.paid_by_member_id,
    createdByUserId: row.created_by_user_id,
    category: row.category as ExpenseCategory,
    expenseDate: row.expense_date,
    notes: row.notes,
    receiptRef: row.receipt_ref,
    splitMethod: row.split_method as SplitMethod,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

function mapPayer(row: ExpensePayerRow): ExpensePayerRecord {
  return {
    id: row.id,
    expenseId: row.expense_id,
    groupId: row.group_id,
    memberId: row.member_id,
    amountMinor: row.amount_minor,
  };
}

function mapSplit(row: ExpenseSplitRow): ExpenseSplitRecord {
  return {
    id: row.id,
    expenseId: row.expense_id,
    groupId: row.group_id,
    memberId: row.member_id,
    owedMinor: row.owed_minor,
    shareValue: row.share_value,
    included: row.included === 1,
  };
}

function mapSettlement(row: SettlementRow): SettlementRecord {
  return {
    id: row.id,
    groupId: row.group_id,
    fromMemberId: row.from_member_id,
    toMemberId: row.to_member_id,
    amountMinor: row.amount_minor,
    currency: row.currency as CurrencyCode,
    settledAt: row.settled_at,
    notes: row.notes,
    createdByUserId: row.created_by_user_id,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

function mapActivity(row: ActivityRow): ActivityLogRecord {
  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(row.payload_json) as Record<string, unknown>;
  } catch {
    payload = {};
  }
  return {
    id: row.id,
    groupId: row.group_id,
    actorUserId: row.actor_user_id,
    actorMemberId: row.actor_member_id,
    action: row.action,
    entityType: row.entity_type as SyncEntityType,
    entityId: row.entity_id,
    payload,
    createdAt: row.created_at,
  };
}

function mapOutbox(row: OutboxRow): SyncOutboxRecord {
  return {
    mutationId: row.mutation_id,
    entityType: row.entity_type as SyncEntityType,
    entityId: row.entity_id,
    groupId: row.group_id,
    operation: row.operation as OutboxOperation,
    payloadJson: row.payload_json,
    expectedRevision: row.expected_revision,
    status: row.status as OutboxStatus,
    retryCount: row.retry_count,
    nextRetryAt: row.next_retry_at,
    lastError: row.last_error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class SqliteRepository implements LocalRepository {
  private initialized = false;

  constructor(private readonly driver: SqlDriver) {}

  async init(): Promise<void> {
    if (this.initialized) return;

    await this.driver.execAsync('PRAGMA foreign_keys = ON;');
    await this.driver.execAsync(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );`,
    );

    const appliedRows = await this.driver.getAllAsync<{ version: number }>(
      'SELECT version FROM schema_migrations ORDER BY version ASC;',
    );
    const appliedSet = new Set(appliedRows.map((r) => r.version));

    for (const migration of SQLITE_MIGRATIONS) {
      if (appliedSet.has(migration.version)) continue;
      await this.driver.withTransactionAsync(async () => {
        for (const stmt of migration.statements) {
          await this.driver.execAsync(stmt);
        }
        await this.driver.runAsync(
          'INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?);',
          [migration.version, migration.name, new Date().toISOString()],
        );
      });
    }

    this.initialized = true;
  }

  async getSchemaVersion(): Promise<number> {
    await this.init();
    const row = await this.driver.getFirstAsync<{ max_ver: number | null }>(
      'SELECT MAX(version) AS max_ver FROM schema_migrations;',
    );
    return row?.max_ver ?? 0;
  }

  async getMetadata(key: string): Promise<string | null> {
    await this.init();
    const row = await this.driver.getFirstAsync<{ value: string }>(
      'SELECT value FROM sync_metadata WHERE key = ?;',
      [key],
    );
    return row?.value ?? null;
  }

  async setMetadata(key: string, value: string): Promise<void> {
    await this.init();
    const now = new Date().toISOString();
    await this.driver.runAsync(
      `INSERT INTO sync_metadata (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;`,
      [key, value, now],
    );
  }

  async listGroups(includeDeleted = false): Promise<GroupRecord[]> {
    await this.init();
    const sql = includeDeleted
      ? 'SELECT * FROM groups ORDER BY updated_at DESC;'
      : 'SELECT * FROM groups WHERE deleted_at IS NULL ORDER BY updated_at DESC;';
    const rows = await this.driver.getAllAsync<GroupRow>(sql);
    return rows.map(mapGroup);
  }

  async getGroup(groupId: string): Promise<GroupRecord | null> {
    await this.init();
    const row = await this.driver.getFirstAsync<GroupRow>(
      'SELECT * FROM groups WHERE id = ?;',
      [groupId],
    );
    return row ? mapGroup(row) : null;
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
    const sql = includeRemoved
      ? 'SELECT * FROM group_members WHERE group_id = ? AND deleted_at IS NULL ORDER BY created_at ASC;'
      : "SELECT * FROM group_members WHERE group_id = ? AND status = 'active' AND deleted_at IS NULL ORDER BY created_at ASC;";
    const rows = await this.driver.getAllAsync<MemberRow>(sql, [groupId]);
    return rows.map(mapMember);
  }

  async listAllMembers(): Promise<GroupMemberRecord[]> {
    await this.init();
    const rows = await this.driver.getAllAsync<MemberRow>(
      'SELECT * FROM group_members WHERE deleted_at IS NULL;',
    );
    return rows.map(mapMember);
  }

  async listExpenses(groupId: string, includeDeleted = false): Promise<ExpenseBundle[]> {
    await this.init();
    const expSql = includeDeleted
      ? 'SELECT * FROM expenses WHERE group_id = ? ORDER BY expense_date DESC, created_at DESC;'
      : 'SELECT * FROM expenses WHERE group_id = ? AND deleted_at IS NULL ORDER BY expense_date DESC, created_at DESC;';
    const [expRows, payerRows, splitRows] = await Promise.all([
      this.driver.getAllAsync<ExpenseRow>(expSql, [groupId]),
      this.driver.getAllAsync<ExpensePayerRow>(
        'SELECT * FROM expense_payers WHERE group_id = ?;',
        [groupId],
      ),
      this.driver.getAllAsync<ExpenseSplitRow>(
        'SELECT * FROM expense_splits WHERE group_id = ?;',
        [groupId],
      ),
    ]);

    const payersByExp = new Map<string, ExpensePayerRecord[]>();
    for (const row of payerRows) {
      const list = payersByExp.get(row.expense_id) ?? [];
      list.push(mapPayer(row));
      payersByExp.set(row.expense_id, list);
    }

    const splitsByExp = new Map<string, ExpenseSplitRecord[]>();
    for (const row of splitRows) {
      const list = splitsByExp.get(row.expense_id) ?? [];
      list.push(mapSplit(row));
      splitsByExp.set(row.expense_id, list);
    }

    return expRows.map((row) => ({
      expense: mapExpense(row),
      payers: payersByExp.get(row.id) ?? [],
      splits: splitsByExp.get(row.id) ?? [],
    }));
  }

  async getExpense(expenseId: string): Promise<ExpenseBundle | null> {
    await this.init();
    const row = await this.driver.getFirstAsync<ExpenseRow>(
      'SELECT * FROM expenses WHERE id = ?;',
      [expenseId],
    );
    if (!row) return null;
    const [payerRows, splitRows] = await Promise.all([
      this.driver.getAllAsync<ExpensePayerRow>(
        'SELECT * FROM expense_payers WHERE expense_id = ?;',
        [expenseId],
      ),
      this.driver.getAllAsync<ExpenseSplitRow>(
        'SELECT * FROM expense_splits WHERE expense_id = ?;',
        [expenseId],
      ),
    ]);
    return {
      expense: mapExpense(row),
      payers: payerRows.map(mapPayer),
      splits: splitRows.map(mapSplit),
    };
  }

  async listSettlements(groupId: string, includeDeleted = false): Promise<SettlementRecord[]> {
    await this.init();
    const sql = includeDeleted
      ? 'SELECT * FROM settlements WHERE group_id = ? ORDER BY settled_at DESC;'
      : 'SELECT * FROM settlements WHERE group_id = ? AND deleted_at IS NULL ORDER BY settled_at DESC;';
    const rows = await this.driver.getAllAsync<SettlementRow>(sql, [groupId]);
    return rows.map(mapSettlement);
  }

  async listInvites(groupId: string): Promise<GroupInviteRecord[]> {
    await this.init();
    const rows = await this.driver.getAllAsync<InviteRow>(
      'SELECT * FROM group_invites WHERE group_id = ? ORDER BY created_at DESC;',
      [groupId],
    );
    return rows.map(mapInvite);
  }

  async listActivityLogs(groupId?: string, limit = 100): Promise<ActivityLogRecord[]> {
    await this.init();
    if (groupId) {
      const rows = await this.driver.getAllAsync<ActivityRow>(
        'SELECT * FROM activity_logs WHERE group_id = ? ORDER BY created_at DESC LIMIT ?;',
        [groupId, limit],
      );
      return rows.map(mapActivity);
    }
    const rows = await this.driver.getAllAsync<ActivityRow>(
      'SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT ?;',
      [limit],
    );
    return rows.map(mapActivity);
  }

  private async enqueueOutboxSql(params: {
    mutationId?: string;
    entityType: SyncEntityType;
    entityId: string;
    groupId: string;
    operation: OutboxOperation;
    payload: Record<string, unknown>;
    expectedRevision: number;
  }): Promise<string> {
    const mutationId = params.mutationId ?? generateUuid();
    const now = new Date().toISOString();
    await this.driver.runAsync(
      `INSERT INTO sync_outbox (
        mutation_id, entity_type, entity_id, group_id, operation,
        payload_json, expected_revision, status, retry_count, next_retry_at,
        last_error, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?, NULL, ?, ?);`,
      [
        mutationId,
        params.entityType,
        params.entityId,
        params.groupId,
        params.operation,
        JSON.stringify(params.payload),
        params.expectedRevision,
        now,
        now,
        now,
      ],
    );
    return mutationId;
  }

  private async insertActivitySql(log: ActivityLogRecord): Promise<void> {
    await this.driver.runAsync(
      `INSERT OR IGNORE INTO activity_logs (
        id, group_id, actor_user_id, actor_member_id, action, entity_type, entity_id, payload_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        log.id,
        log.groupId,
        log.actorUserId,
        log.actorMemberId,
        log.action,
        log.entityType,
        log.entityId,
        JSON.stringify(log.payload),
        log.createdAt,
      ],
    );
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

    let mutationId = '';

    await this.driver.withTransactionAsync(async () => {
      await this.driver.runAsync(
        `INSERT INTO groups (
          id, name, type, currency, owner_user_id, allow_member_edit_all,
          revision, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, NULL);`,
        [
          group.id,
          group.name,
          group.type,
          group.currency,
          group.ownerUserId,
          group.allowMemberEditAll ? 1 : 0,
          now,
          now,
        ],
      );

      await this.driver.runAsync(
        `INSERT INTO group_members (
          id, group_id, user_id, display_name, member_count, role, status, revision, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, 'owner', 'active', 1, ?, ?, NULL);`,
        [
          ownerMember.id,
          group.id,
          ownerMember.userId,
          ownerMember.displayName,
          ownerMember.memberCount,
          now,
          now,
        ],
      );

      await this.driver.runAsync(
        `INSERT INTO group_invites (
          id, group_id, token_hash, raw_token_local, code_hint, created_by_user_id,
          expires_at, revoked_at, max_uses, use_count, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 100, 0, ?);`,
        [
          invite.id,
          group.id,
          invite.tokenHash,
          invite.rawTokenLocal,
          invite.codeHint,
          invite.createdByUserId,
          invite.expiresAt,
          now,
        ],
      );

      await this.insertActivitySql({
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

      mutationId = await this.enqueueOutboxSql({
        entityType: 'group',
        entityId: group.id,
        groupId: group.id,
        operation: 'create_group',
        expectedRevision: 0,
        payload: {
          group,
          ownerMember,
          invite: {
            id: invite.id,
            tokenHash: invite.tokenHash,
            codeHint: invite.codeHint,
            expiresAt: invite.expiresAt,
          },
        },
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
        await this.driver.runAsync(
          `INSERT INTO group_members (
            id, group_id, user_id, display_name, member_count, role, status, revision, created_at, updated_at, deleted_at
          ) VALUES (?, ?, NULL, ?, ?, 'member', 'active', 1, ?, ?, NULL);`,
          [friendMember.id, group.id, friendMember.displayName, friendMember.memberCount, now, now],
        );
        await this.enqueueOutboxSql({
          entityType: 'member',
          entityId: friendMember.id,
          groupId: group.id,
          operation: 'upsert_member',
          expectedRevision: 0,
          payload: { member: friendMember, deleted: false },
        });
      }
    });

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

    await this.driver.withTransactionAsync(async () => {
      await this.driver.runAsync(
        `UPDATE groups SET
          name = ?, type = ?, currency = ?, allow_member_edit_all = ?,
          revision = ?, updated_at = ?, deleted_at = ?
         WHERE id = ?;`,
        [
          updated.name,
          updated.type,
          updated.currency,
          updated.allowMemberEditAll ? 1 : 0,
          updated.revision,
          updated.updatedAt,
          updated.deletedAt,
          updated.id,
        ],
      );

      await this.insertActivitySql({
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

      await this.enqueueOutboxSql({
        entityType: 'group',
        entityId: updated.id,
        groupId: updated.id,
        operation: 'update_group',
        expectedRevision,
        payload: { group: updated, deleted },
      });
    });
  }

  async saveInviteRotation(
    invite: GroupInviteRecord,
    actorUserId: string,
    actorMemberId: string | null,
    revokePrevious = true,
  ): Promise<void> {
    await this.init();
    const now = new Date().toISOString();
    await this.driver.withTransactionAsync(async () => {
      if (revokePrevious) {
        await this.driver.runAsync(
          'UPDATE group_invites SET revoked_at = ? WHERE group_id = ? AND revoked_at IS NULL;',
          [now, invite.groupId],
        );
      }

      await this.driver.runAsync(
        `INSERT INTO group_invites (
          id, group_id, token_hash, raw_token_local, code_hint, created_by_user_id,
          expires_at, revoked_at, max_uses, use_count, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?);`,
        [
          invite.id,
          invite.groupId,
          invite.tokenHash,
          invite.rawTokenLocal,
          invite.codeHint,
          invite.createdByUserId,
          invite.expiresAt,
          invite.maxUses,
          invite.useCount,
          invite.createdAt,
        ],
      );

      await this.insertActivitySql({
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

      await this.enqueueOutboxSql({
        entityType: 'invite',
        entityId: invite.id,
        groupId: invite.groupId,
        operation: 'rotate_invite',
        expectedRevision: 0,
        payload: { invite, revokePrevious },
      });
    });
  }

  async revokeGroupInvitesLocal(
    groupId: string,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void> {
    await this.init();
    const now = new Date().toISOString();
    await this.driver.withTransactionAsync(async () => {
      await this.driver.runAsync(
        'UPDATE group_invites SET revoked_at = ? WHERE group_id = ? AND revoked_at IS NULL;',
        [now, groupId],
      );

      await this.insertActivitySql({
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

      await this.enqueueOutboxSql({
        entityType: 'invite',
        entityId: groupId,
        groupId,
        operation: 'revoke_invites',
        expectedRevision: 0,
        payload: { groupId },
      });
    });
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
    const nextRevision = isNew ? 1 : member.revision + 1;
    const nextMember: GroupMemberRecord = {
      ...member,
      memberCount: Math.max(1, member.memberCount ?? 1),
      revision: nextRevision,
      updatedAt: now,
      createdAt: isNew ? now : member.createdAt,
    };

    await this.driver.withTransactionAsync(async () => {
      await this.driver.runAsync(
        `INSERT INTO group_members (
          id, group_id, user_id, display_name, member_count, role, status, revision, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          display_name = excluded.display_name,
          member_count = excluded.member_count,
          role = excluded.role,
          status = excluded.status,
          revision = excluded.revision,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at;`,
        [
          nextMember.id,
          nextMember.groupId,
          nextMember.userId,
          nextMember.displayName,
          nextMember.memberCount,
          nextMember.role,
          nextMember.status,
          nextMember.revision,
          nextMember.createdAt,
          nextMember.updatedAt,
          nextMember.deletedAt,
        ],
      );

      await this.insertActivitySql({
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

      await this.enqueueOutboxSql({
        entityType: 'member',
        entityId: nextMember.id,
        groupId: nextMember.groupId,
        operation: 'upsert_member',
        expectedRevision,
        payload: {
          member: nextMember,
          deleted: nextMember.deletedAt !== null || nextMember.status === 'removed',
        },
      });
    });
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
    const nextRevision = isNew ? 1 : bundle.expense.revision + 1;
    const nextExpense: ExpenseRecord = {
      ...bundle.expense,
      revision: nextRevision,
      createdAt: isNew ? now : bundle.expense.createdAt,
      updatedAt: now,
    };

    await this.driver.withTransactionAsync(async () => {
      await this.driver.runAsync(
        `INSERT INTO expenses (
          id, group_id, description, amount_minor, currency, paid_by_member_id,
          created_by_user_id, category, expense_date, notes, receipt_ref,
          split_method, revision, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          description = excluded.description,
          amount_minor = excluded.amount_minor,
          paid_by_member_id = excluded.paid_by_member_id,
          category = excluded.category,
          expense_date = excluded.expense_date,
          notes = excluded.notes,
          receipt_ref = excluded.receipt_ref,
          split_method = excluded.split_method,
          revision = excluded.revision,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at;`,
        [
          nextExpense.id,
          nextExpense.groupId,
          nextExpense.description,
          nextExpense.amountMinor,
          nextExpense.currency,
          nextExpense.paidByMemberId,
          nextExpense.createdByUserId,
          nextExpense.category,
          nextExpense.expenseDate,
          nextExpense.notes,
          nextExpense.receiptRef,
          nextExpense.splitMethod,
          nextExpense.revision,
          nextExpense.createdAt,
          nextExpense.updatedAt,
          nextExpense.deletedAt,
        ],
      );

      await this.driver.runAsync('DELETE FROM expense_payers WHERE expense_id = ?;', [
        nextExpense.id,
      ]);
      for (const p of bundle.payers) {
        await this.driver.runAsync(
          `INSERT INTO expense_payers (id, expense_id, group_id, member_id, amount_minor)
           VALUES (?, ?, ?, ?, ?);`,
          [p.id, nextExpense.id, nextExpense.groupId, p.memberId, p.amountMinor],
        );
      }

      await this.driver.runAsync('DELETE FROM expense_splits WHERE expense_id = ?;', [
        nextExpense.id,
      ]);
      for (const s of bundle.splits) {
        await this.driver.runAsync(
          `INSERT INTO expense_splits (id, expense_id, group_id, member_id, owed_minor, share_value, included)
           VALUES (?, ?, ?, ?, ?, ?, ?);`,
          [
            s.id,
            nextExpense.id,
            nextExpense.groupId,
            s.memberId,
            s.owedMinor,
            s.shareValue,
            s.included ? 1 : 0,
          ],
        );
      }

      await this.insertActivitySql({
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

      await this.enqueueOutboxSql({
        entityType: 'expense',
        entityId: nextExpense.id,
        groupId: nextExpense.groupId,
        operation: 'upsert_expense',
        expectedRevision,
        payload: {
          expense: nextExpense,
          payers: bundle.payers,
          splits: bundle.splits,
          deleted: false,
        },
      });
    });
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

    await this.driver.withTransactionAsync(async () => {
      await this.driver.runAsync(
        'UPDATE expenses SET deleted_at = ?, revision = ?, updated_at = ? WHERE id = ?;',
        [deletedExpense.deletedAt, deletedExpense.revision, deletedExpense.updatedAt, expenseId],
      );

      await this.insertActivitySql({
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

      await this.enqueueOutboxSql({
        entityType: 'expense',
        entityId: expenseId,
        groupId: deletedExpense.groupId,
        operation: 'upsert_expense',
        expectedRevision,
        payload: {
          expense: deletedExpense,
          payers: existing.payers,
          splits: existing.splits,
          deleted: true,
        },
      });
    });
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

    await this.driver.withTransactionAsync(async () => {
      await this.driver.runAsync(
        `INSERT INTO settlements (
          id, group_id, from_member_id, to_member_id, amount_minor, currency,
          settled_at, notes, created_by_user_id, revision, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          from_member_id = excluded.from_member_id,
          to_member_id = excluded.to_member_id,
          amount_minor = excluded.amount_minor,
          settled_at = excluded.settled_at,
          notes = excluded.notes,
          revision = excluded.revision,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at;`,
        [
          nextSettlement.id,
          nextSettlement.groupId,
          nextSettlement.fromMemberId,
          nextSettlement.toMemberId,
          nextSettlement.amountMinor,
          nextSettlement.currency,
          nextSettlement.settledAt,
          nextSettlement.notes,
          nextSettlement.createdByUserId,
          nextSettlement.revision,
          nextSettlement.createdAt,
          nextSettlement.updatedAt,
          nextSettlement.deletedAt,
        ],
      );

      await this.insertActivitySql({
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

      await this.enqueueOutboxSql({
        entityType: 'settlement',
        entityId: nextSettlement.id,
        groupId: nextSettlement.groupId,
        operation: 'upsert_settlement',
        expectedRevision,
        payload: { settlement: nextSettlement, deleted: false },
      });
    });
  }

  async softDeleteSettlementLocal(
    settlementId: string,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void> {
    await this.init();
    const row = await this.driver.getFirstAsync<SettlementRow>(
      'SELECT * FROM settlements WHERE id = ?;',
      [settlementId],
    );
    if (!row) return;
    const existing = mapSettlement(row);
    const now = new Date().toISOString();
    const expectedRevision = existing.revision;
    const nextSettlement: SettlementRecord = {
      ...existing,
      revision: existing.revision + 1,
      updatedAt: now,
      deletedAt: now,
    };

    await this.driver.withTransactionAsync(async () => {
      await this.driver.runAsync(
        'UPDATE settlements SET deleted_at = ?, revision = ?, updated_at = ? WHERE id = ?;',
        [nextSettlement.deletedAt, nextSettlement.revision, nextSettlement.updatedAt, settlementId],
      );

      await this.insertActivitySql({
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

      await this.enqueueOutboxSql({
        entityType: 'settlement',
        entityId: settlementId,
        groupId: nextSettlement.groupId,
        operation: 'upsert_settlement',
        expectedRevision,
        payload: { settlement: nextSettlement, deleted: true },
      });
    });
  }

  async listOutbox(statuses?: OutboxStatus[]): Promise<SyncOutboxRecord[]> {
    await this.init();
    if (!statuses || statuses.length === 0) {
      const rows = await this.driver.getAllAsync<OutboxRow>(
        'SELECT * FROM sync_outbox ORDER BY created_at ASC;',
      );
      return rows.map(mapOutbox);
    }
    const placeholders = statuses.map(() => '?').join(', ');
    const rows = await this.driver.getAllAsync<OutboxRow>(
      `SELECT * FROM sync_outbox WHERE status IN (${placeholders}) ORDER BY created_at ASC;`,
      statuses,
    );
    return rows.map(mapOutbox);
  }

  async updateOutboxItem(mutationId: string, patch: Partial<SyncOutboxRecord>): Promise<void> {
    await this.init();
    const existing = await this.driver.getFirstAsync<OutboxRow>(
      'SELECT * FROM sync_outbox WHERE mutation_id = ?;',
      [mutationId],
    );
    if (!existing) return;

    await this.driver.runAsync(
      `UPDATE sync_outbox SET
        status = ?, retry_count = ?, next_retry_at = ?, last_error = ?,
        expected_revision = ?, payload_json = ?, updated_at = ?
       WHERE mutation_id = ?;`,
      [
        patch.status ?? existing.status,
        patch.retryCount ?? existing.retry_count,
        patch.nextRetryAt ?? existing.next_retry_at,
        patch.lastError !== undefined ? patch.lastError : existing.last_error,
        patch.expectedRevision ?? existing.expected_revision,
        patch.payloadJson ?? existing.payload_json,
        patch.updatedAt ?? new Date().toISOString(),
        mutationId,
      ],
    );
  }

  async removeOutboxItem(mutationId: string): Promise<void> {
    await this.init();
    await this.driver.runAsync('DELETE FROM sync_outbox WHERE mutation_id = ?;', [mutationId]);
  }

  async replaceLocalGroupFromServer(group: GroupRecord): Promise<void> {
    await this.init();
    await this.driver.runAsync(
      `INSERT INTO groups (
        id, name, type, currency, owner_user_id, allow_member_edit_all,
        revision, created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        type = excluded.type,
        currency = excluded.currency,
        allow_member_edit_all = excluded.allow_member_edit_all,
        revision = excluded.revision,
        updated_at = excluded.updated_at,
        deleted_at = excluded.deleted_at;`,
      [
        group.id,
        group.name,
        group.type,
        group.currency,
        group.ownerUserId,
        group.allowMemberEditAll ? 1 : 0,
        group.revision,
        group.createdAt,
        group.updatedAt,
        group.deletedAt,
      ],
    );
  }

  async replaceLocalMemberFromServer(member: GroupMemberRecord): Promise<void> {
    await this.init();
    await this.driver.runAsync(
      `INSERT INTO group_members (
        id, group_id, user_id, display_name, member_count, role, status, revision, created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        user_id = excluded.user_id,
        display_name = excluded.display_name,
        member_count = excluded.member_count,
        role = excluded.role,
        status = excluded.status,
        revision = excluded.revision,
        updated_at = excluded.updated_at,
        deleted_at = excluded.deleted_at;`,
      [
        member.id,
        member.groupId,
        member.userId,
        member.displayName,
        Math.max(1, member.memberCount ?? 1),
        member.role,
        member.status,
        member.revision,
        member.createdAt,
        member.updatedAt,
        member.deletedAt,
      ],
    );
  }

  async replaceLocalExpenseFromServer(bundle: ExpenseBundle): Promise<void> {
    await this.init();
    await this.driver.withTransactionAsync(async () => {
      await this.upsertExpenseFromServerSql(bundle);
    });
  }

  async replaceLocalSettlementFromServer(settlement: SettlementRecord): Promise<void> {
    await this.init();
    await this.upsertSettlementFromServerSql(settlement);
  }

  private async upsertExpenseFromServerSql(bundle: ExpenseBundle): Promise<void> {
    const e = bundle.expense;
    await this.driver.runAsync(
      `INSERT INTO expenses (
        id, group_id, description, amount_minor, currency, paid_by_member_id,
        created_by_user_id, category, expense_date, notes, receipt_ref,
        split_method, revision, created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        description = excluded.description,
        amount_minor = excluded.amount_minor,
        paid_by_member_id = excluded.paid_by_member_id,
        category = excluded.category,
        expense_date = excluded.expense_date,
        notes = excluded.notes,
        receipt_ref = excluded.receipt_ref,
        split_method = excluded.split_method,
        revision = excluded.revision,
        updated_at = excluded.updated_at,
        deleted_at = excluded.deleted_at;`,
      [
        e.id,
        e.groupId,
        e.description,
        e.amountMinor,
        e.currency,
        e.paidByMemberId,
        e.createdByUserId,
        e.category,
        e.expenseDate,
        e.notes,
        e.receiptRef,
        e.splitMethod,
        e.revision,
        e.createdAt,
        e.updatedAt,
        e.deletedAt,
      ],
    );

    await this.driver.runAsync('DELETE FROM expense_payers WHERE expense_id = ?;', [e.id]);
    for (const p of bundle.payers) {
      await this.driver.runAsync(
        `INSERT INTO expense_payers (id, expense_id, group_id, member_id, amount_minor)
         VALUES (?, ?, ?, ?, ?);`,
        [p.id, e.id, e.groupId, p.memberId, p.amountMinor],
      );
    }

    await this.driver.runAsync('DELETE FROM expense_splits WHERE expense_id = ?;', [e.id]);
    for (const s of bundle.splits) {
      await this.driver.runAsync(
        `INSERT INTO expense_splits (id, expense_id, group_id, member_id, owed_minor, share_value, included)
         VALUES (?, ?, ?, ?, ?, ?, ?);`,
        [s.id, e.id, e.groupId, s.memberId, s.owedMinor, s.shareValue, s.included ? 1 : 0],
      );
    }
  }

  private async upsertSettlementFromServerSql(s: SettlementRecord): Promise<void> {
    await this.driver.runAsync(
      `INSERT INTO settlements (
        id, group_id, from_member_id, to_member_id, amount_minor, currency,
        settled_at, notes, created_by_user_id, revision, created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        from_member_id = excluded.from_member_id,
        to_member_id = excluded.to_member_id,
        amount_minor = excluded.amount_minor,
        settled_at = excluded.settled_at,
        notes = excluded.notes,
        revision = excluded.revision,
        updated_at = excluded.updated_at,
        deleted_at = excluded.deleted_at;`,
      [
        s.id,
        s.groupId,
        s.fromMemberId,
        s.toMemberId,
        s.amountMinor,
        s.currency,
        s.settledAt,
        s.notes,
        s.createdByUserId,
        s.revision,
        s.createdAt,
        s.updatedAt,
        s.deletedAt,
      ],
    );
  }

  async applyAuthoritativeGroupDelta(delta: RemoteGroupDelta): Promise<void> {
    await this.init();
    const pendingItems = await this.listOutbox(['pending', 'in_flight', 'conflict']);
    const pendingEntityIds = new Set(pendingItems.map((i) => i.entityId));

    await this.driver.withTransactionAsync(async () => {
      if (delta.group && !pendingEntityIds.has(delta.group.id)) {
        await this.replaceLocalGroupFromServer(delta.group);
      }

      for (const m of delta.members) {
        if (pendingEntityIds.has(m.id)) continue;
        await this.replaceLocalMemberFromServer(m);
      }

      for (const bundle of delta.expenses) {
        if (pendingEntityIds.has(bundle.expense.id)) continue;
        await this.upsertExpenseFromServerSql(bundle);
      }

      for (const s of delta.settlements) {
        if (pendingEntityIds.has(s.id)) continue;
        await this.upsertSettlementFromServerSql(s);
      }

      for (const inv of delta.invites) {
        const existingInv = await this.driver.getFirstAsync<{ raw_token_local: string | null }>(
          'SELECT raw_token_local FROM group_invites WHERE id = ?;',
          [inv.id],
        );
        await this.driver.runAsync(
          `INSERT INTO group_invites (
            id, group_id, token_hash, raw_token_local, code_hint, created_by_user_id,
            expires_at, revoked_at, max_uses, use_count, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            revoked_at = excluded.revoked_at,
            expires_at = excluded.expires_at,
            use_count = excluded.use_count,
            raw_token_local = COALESCE(group_invites.raw_token_local, excluded.raw_token_local);`,
          [
            inv.id,
            inv.groupId,
            inv.tokenHash,
            existingInv?.raw_token_local ?? inv.rawTokenLocal,
            inv.codeHint,
            inv.createdByUserId,
            inv.expiresAt,
            inv.revokedAt,
            inv.maxUses,
            inv.useCount,
            inv.createdAt,
          ],
        );
      }

      for (const log of delta.activityLogs) {
        await this.insertActivitySql(log);
      }
    });
  }

  async applyRemoteJoinedGroup(group: GroupRecord, member: GroupMemberRecord): Promise<void> {
    await this.init();
    await this.driver.withTransactionAsync(async () => {
      await this.replaceLocalGroupFromServer(group);
      await this.replaceLocalMemberFromServer(member);
    });
  }

  async getAllDataForBackup(): Promise<BackupDataPayload> {
    await this.init();
    const [groups, members, expRows, payerRows, splitRows, settlements, activityLogs, invites] =
      await Promise.all([
        this.driver.getAllAsync<GroupRow>('SELECT * FROM groups;'),
        this.driver.getAllAsync<MemberRow>('SELECT * FROM group_members;'),
        this.driver.getAllAsync<ExpenseRow>('SELECT * FROM expenses;'),
        this.driver.getAllAsync<ExpensePayerRow>('SELECT * FROM expense_payers;'),
        this.driver.getAllAsync<ExpenseSplitRow>('SELECT * FROM expense_splits;'),
        this.driver.getAllAsync<SettlementRow>('SELECT * FROM settlements;'),
        this.driver.getAllAsync<ActivityRow>('SELECT * FROM activity_logs ORDER BY created_at DESC;'),
        this.driver.getAllAsync<InviteRow>('SELECT * FROM group_invites;'),
      ]);

    const payersByExp = new Map<string, ExpensePayerRecord[]>();
    for (const r of payerRows) {
      const list = payersByExp.get(r.expense_id) ?? [];
      list.push(mapPayer(r));
      payersByExp.set(r.expense_id, list);
    }

    const splitsByExp = new Map<string, ExpenseSplitRecord[]>();
    for (const r of splitRows) {
      const list = splitsByExp.get(r.expense_id) ?? [];
      list.push(mapSplit(r));
      splitsByExp.set(r.expense_id, list);
    }

    return {
      groups: groups.map(mapGroup),
      members: members.map(mapMember),
      expenses: expRows.map((row) => ({
        expense: mapExpense(row),
        payers: payersByExp.get(row.id) ?? [],
        splits: splitsByExp.get(row.id) ?? [],
      })),
      settlements: settlements.map(mapSettlement),
      activityLogs: activityLogs.map(mapActivity),
      invites: invites.map(mapInvite),
    };
  }

  async applyBackupImport(plan: BackupImportPlan): Promise<void> {
    await this.init();
    await this.driver.withTransactionAsync(async () => {
      for (const g of plan.groupsToUpsert) {
        await this.replaceLocalGroupFromServer(g);
      }
      for (const m of plan.membersToUpsert) {
        await this.replaceLocalMemberFromServer(m);
      }
      for (const b of plan.expensesToUpsert) {
        await this.upsertExpenseFromServerSql(b);
      }
      for (const s of plan.settlementsToUpsert) {
        await this.upsertSettlementFromServerSql(s);
      }
      for (const inv of plan.invitesToUpsert) {
        await this.driver.runAsync(
          `INSERT OR IGNORE INTO group_invites (
            id, group_id, token_hash, raw_token_local, code_hint, created_by_user_id,
            expires_at, revoked_at, max_uses, use_count, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            inv.id,
            inv.groupId,
            inv.tokenHash,
            inv.rawTokenLocal,
            inv.codeHint,
            inv.createdByUserId,
            inv.expiresAt,
            inv.revokedAt,
            inv.maxUses,
            inv.useCount,
            inv.createdAt,
          ],
        );
      }
      for (const log of plan.activityLogsToInsert) {
        await this.insertActivitySql(log);
      }
    });
  }
}

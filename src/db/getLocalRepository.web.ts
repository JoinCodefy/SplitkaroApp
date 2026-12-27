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
import { DexieRepository } from './dexie/DexieRepository';
import { InMemoryRepository } from './memory/InMemoryRepository';
import type {
  BackupDataPayload,
  BackupImportPlan,
  CreateGroupOfflineInput,
  LocalRepository,
  RemoteGroupDelta,
} from './repository';

/**
 * Wraps DexieRepository on Web and transparently falls back to InMemoryRepository
 * if IndexedDB is unavailable or blocked (e.g., restricted webviews, SSR, private mode).
 */
export class SafeWebRepository implements LocalRepository {
  private activeRepo: LocalRepository | null = null;
  private initPromise: Promise<LocalRepository> | null = null;

  private async ensureBackend(): Promise<LocalRepository> {
    if (this.activeRepo) return this.activeRepo;
    if (!this.initPromise) {
      this.initPromise = (async () => {
        if (typeof globalThis.indexedDB === 'undefined') {
          const fallback = new InMemoryRepository();
          await fallback.init();
          this.activeRepo = fallback;
          return fallback;
        }
        try {
          const dexie = new DexieRepository('splitkaro_db');
          await dexie.init();
          this.activeRepo = dexie;
          return dexie;
        } catch {
          const fallback = new InMemoryRepository();
          await fallback.init();
          this.activeRepo = fallback;
          return fallback;
        }
      })();
    }
    return this.initPromise;
  }

  async init(): Promise<void> {
    await this.ensureBackend();
  }
  async getSchemaVersion(): Promise<number> {
    return (await this.ensureBackend()).getSchemaVersion();
  }
  async getMetadata(key: string): Promise<string | null> {
    return (await this.ensureBackend()).getMetadata(key);
  }
  async setMetadata(key: string, value: string): Promise<void> {
    return (await this.ensureBackend()).setMetadata(key, value);
  }
  async listGroups(includeDeleted?: boolean): Promise<GroupRecord[]> {
    return (await this.ensureBackend()).listGroups(includeDeleted);
  }
  async getGroup(groupId: string): Promise<GroupRecord | null> {
    return (await this.ensureBackend()).getGroup(groupId);
  }
  async getGroupSnapshot(groupId: string): Promise<GroupSnapshot | null> {
    return (await this.ensureBackend()).getGroupSnapshot(groupId);
  }
  async listMembers(groupId: string, includeRemoved?: boolean): Promise<GroupMemberRecord[]> {
    return (await this.ensureBackend()).listMembers(groupId, includeRemoved);
  }
  async listAllMembers(): Promise<GroupMemberRecord[]> {
    return (await this.ensureBackend()).listAllMembers();
  }
  async listExpenses(groupId: string, includeDeleted?: boolean): Promise<ExpenseBundle[]> {
    return (await this.ensureBackend()).listExpenses(groupId, includeDeleted);
  }
  async getExpense(expenseId: string): Promise<ExpenseBundle | null> {
    return (await this.ensureBackend()).getExpense(expenseId);
  }
  async listSettlements(groupId: string, includeDeleted?: boolean): Promise<SettlementRecord[]> {
    return (await this.ensureBackend()).listSettlements(groupId, includeDeleted);
  }
  async listInvites(groupId: string): Promise<GroupInviteRecord[]> {
    return (await this.ensureBackend()).listInvites(groupId);
  }
  async listActivityLogs(groupId?: string, limit?: number): Promise<ActivityLogRecord[]> {
    return (await this.ensureBackend()).listActivityLogs(groupId, limit);
  }
  async createGroupOfflineFirst(input: CreateGroupOfflineInput) {
    return (await this.ensureBackend()).createGroupOfflineFirst(input);
  }
  async saveGroupUpdate(
    group: GroupRecord,
    actorUserId: string,
    actorMemberId: string | null,
    deleted?: boolean,
  ): Promise<void> {
    return (await this.ensureBackend()).saveGroupUpdate(group, actorUserId, actorMemberId, deleted);
  }
  async saveInviteRotation(
    invite: GroupInviteRecord,
    actorUserId: string,
    actorMemberId: string | null,
    revokePrevious?: boolean,
  ): Promise<void> {
    return (await this.ensureBackend()).saveInviteRotation(
      invite,
      actorUserId,
      actorMemberId,
      revokePrevious,
    );
  }
  async revokeGroupInvitesLocal(
    groupId: string,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void> {
    return (await this.ensureBackend()).revokeGroupInvitesLocal(groupId, actorUserId, actorMemberId);
  }
  async upsertMemberLocal(
    member: GroupMemberRecord,
    isNew: boolean,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void> {
    return (await this.ensureBackend()).upsertMemberLocal(member, isNew, actorUserId, actorMemberId);
  }
  async upsertExpenseLocal(
    bundle: ExpenseBundle,
    isNew: boolean,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void> {
    return (await this.ensureBackend()).upsertExpenseLocal(bundle, isNew, actorUserId, actorMemberId);
  }
  async softDeleteExpenseLocal(
    expenseId: string,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void> {
    return (await this.ensureBackend()).softDeleteExpenseLocal(expenseId, actorUserId, actorMemberId);
  }
  async upsertSettlementLocal(
    settlement: SettlementRecord,
    isNew: boolean,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void> {
    return (await this.ensureBackend()).upsertSettlementLocal(
      settlement,
      isNew,
      actorUserId,
      actorMemberId,
    );
  }
  async softDeleteSettlementLocal(
    settlementId: string,
    actorUserId: string,
    actorMemberId: string | null,
  ): Promise<void> {
    return (await this.ensureBackend()).softDeleteSettlementLocal(
      settlementId,
      actorUserId,
      actorMemberId,
    );
  }
  async listOutbox(statuses?: OutboxStatus[]): Promise<SyncOutboxRecord[]> {
    return (await this.ensureBackend()).listOutbox(statuses);
  }
  async updateOutboxItem(mutationId: string, patch: Partial<SyncOutboxRecord>): Promise<void> {
    return (await this.ensureBackend()).updateOutboxItem(mutationId, patch);
  }
  async removeOutboxItem(mutationId: string): Promise<void> {
    return (await this.ensureBackend()).removeOutboxItem(mutationId);
  }
  async applyAuthoritativeGroupDelta(delta: RemoteGroupDelta): Promise<void> {
    return (await this.ensureBackend()).applyAuthoritativeGroupDelta(delta);
  }
  async applyRemoteJoinedGroup(group: GroupRecord, member: GroupMemberRecord): Promise<void> {
    return (await this.ensureBackend()).applyRemoteJoinedGroup(group, member);
  }
  async replaceLocalGroupFromServer(group: GroupRecord): Promise<void> {
    return (await this.ensureBackend()).replaceLocalGroupFromServer(group);
  }
  async replaceLocalMemberFromServer(member: GroupMemberRecord): Promise<void> {
    return (await this.ensureBackend()).replaceLocalMemberFromServer(member);
  }
  async replaceLocalExpenseFromServer(bundle: ExpenseBundle): Promise<void> {
    return (await this.ensureBackend()).replaceLocalExpenseFromServer(bundle);
  }
  async replaceLocalSettlementFromServer(settlement: SettlementRecord): Promise<void> {
    return (await this.ensureBackend()).replaceLocalSettlementFromServer(settlement);
  }
  async getAllDataForBackup(): Promise<BackupDataPayload> {
    return (await this.ensureBackend()).getAllDataForBackup();
  }
  async applyBackupImport(plan: BackupImportPlan): Promise<void> {
    return (await this.ensureBackend()).applyBackupImport(plan);
  }
}

let cachedRepo: LocalRepository | null = null;

export function getLocalRepository(): LocalRepository {
  if (!cachedRepo) {
    cachedRepo = new SafeWebRepository();
  }
  return cachedRepo;
}

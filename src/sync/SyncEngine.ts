import type { LocalRepository } from '@/db/repository';
import type {
  ActivityLogRecord,
  ExpenseBundle,
  GroupInviteRecord,
  GroupMemberRecord,
  GroupRecord,
  SettlementRecord,
  SyncOutboxRecord,
} from '@/domain/types';
import { resolveSyncConflict, type SyncConflictNotice } from './conflictResolver';
import type { RemoteSyncGateway, RpcMutationResult } from './remoteGateway';

export type SyncStatusKind = 'idle' | 'syncing' | 'offline' | 'error';

export interface SyncStateSnapshot {
  status: SyncStatusKind;
  isOnline: boolean;
  pendingCount: number;
  failedCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  conflicts: SyncConflictNotice[];
}

const LAST_SYNCED_AT_KEY = 'last_synced_at_v1';
const CONFLICTS_LOG_KEY = 'sync_conflict_notices_v1';
const EPOCH_ISO = '1970-01-01T00:00:00.000Z';

function groupCursorKey(groupId: string): string {
  return `cursor_group_${groupId}`;
}

export class SyncEngine {
  private state: SyncStateSnapshot = {
    status: 'idle',
    isOnline: true,
    pendingCount: 0,
    failedCount: 0,
    lastSyncedAt: null,
    lastError: null,
    conflicts: [],
  };

  private listeners = new Set<(state: SyncStateSnapshot) => void>();
  private dataChangeListeners = new Set<() => void>();
  private remoteActivityListeners = new Set<
    (event: { group: GroupRecord | null; members: GroupMemberRecord[]; logs: ActivityLogRecord[] }) => void
  >();
  private seenActivityIds = new Set<string>();
  private activeSyncPromise: Promise<void> | null = null;
  private realtimeUnsubscribe: (() => void) | null = null;
  private debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly repo: LocalRepository,
    private readonly gateway: RemoteSyncGateway,
  ) {}

  getState(): SyncStateSnapshot {
    return this.state;
  }

  subscribe(listener: (state: SyncStateSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  subscribeDataChanges(listener: () => void): () => void {
    this.dataChangeListeners.add(listener);
    return () => {
      this.dataChangeListeners.delete(listener);
    };
  }

  subscribeRemoteActivity(
    listener: (event: {
      group: GroupRecord | null;
      members: GroupMemberRecord[];
      logs: ActivityLogRecord[];
    }) => void,
  ): () => void {
    this.remoteActivityListeners.add(listener);
    return () => {
      this.remoteActivityListeners.delete(listener);
    };
  }

  private emitState(patch: Partial<SyncStateSnapshot>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  private emitDataChanged(): void {
    for (const listener of this.dataChangeListeners) {
      listener();
    }
  }

  async refreshOutboxSummary(): Promise<void> {
    const [outbox, lastSyncedAt, conflictsRaw] = await Promise.all([
      this.repo.listOutbox(),
      this.repo.getMetadata(LAST_SYNCED_AT_KEY),
      this.repo.getMetadata(CONFLICTS_LOG_KEY),
    ]);

    let conflicts: SyncConflictNotice[] = this.state.conflicts;
    if (conflictsRaw) {
      try {
        conflicts = JSON.parse(conflictsRaw) as SyncConflictNotice[];
      } catch {
        conflicts = [];
      }
    }

    const pendingCount = outbox.filter((o) => o.status === 'pending' || o.status === 'in_flight').length;
    const failedCount = outbox.filter((o) => o.status === 'failed' || o.status === 'conflict').length;

    this.emitState({
      pendingCount,
      failedCount,
      lastSyncedAt,
      conflicts,
    });
  }

  async setOnline(isOnline: boolean): Promise<void> {
    const changed = this.state.isOnline !== isOnline;
    this.emitState({
      isOnline,
      status: isOnline ? (this.state.status === 'offline' ? 'idle' : this.state.status) : 'offline',
    });
    if (isOnline && changed) {
      await this.syncAll(false);
    }
  }

  async clearConflictNotices(): Promise<void> {
    await this.repo.setMetadata(CONFLICTS_LOG_KEY, JSON.stringify([]));
    this.emitState({ conflicts: [] });
  }

  async syncAll(forceRetry = false): Promise<void> {
    if (this.activeSyncPromise) {
      return this.activeSyncPromise;
    }

    this.activeSyncPromise = this.runSyncCycle(forceRetry).finally(() => {
      this.activeSyncPromise = null;
    });
    return this.activeSyncPromise;
  }

  private async runSyncCycle(forceRetry: boolean): Promise<void> {
    await this.refreshOutboxSummary();

    if (!this.state.isOnline) {
      this.emitState({ status: 'offline' });
      return;
    }

    const ready = await this.gateway.isReady();
    if (!ready) {
      this.emitState({ status: 'idle' });
      return;
    }

    this.emitState({ status: 'syncing', lastError: null });

    try {
      await this.flushOutbox(forceRetry);
      await this.pullAllGroups();

      const now = new Date().toISOString();
      await this.repo.setMetadata(LAST_SYNCED_AT_KEY, now);
      await this.refreshOutboxSummary();
      this.emitState({ status: 'idle', lastSyncedAt: now, lastError: null });
      this.emitDataChanged();
      await this.refreshRealtimeSubscription();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Sync failed';
      await this.refreshOutboxSummary();
      this.emitState({ status: 'error', lastError: message });
    }
  }

  async flushOutbox(forceRetry = false): Promise<void> {
    const nowMs = Date.now();
    const items = await this.repo.listOutbox(['pending', 'failed', 'in_flight']);

    for (const item of items) {
      if (!forceRetry && item.status === 'failed') {
        const retryAtMs = Date.parse(item.nextRetryAt);
        if (Number.isFinite(retryAtMs) && retryAtMs > nowMs) {
          continue;
        }
      }

      await this.repo.updateOutboxItem(item.mutationId, { status: 'in_flight' });

      try {
        const result = await this.dispatchMutation(item);
        if (result.status === 'applied') {
          await this.applyServerConfirmation(item, result);
          await this.repo.removeOutboxItem(item.mutationId);
        } else {
          await this.handleConflict(item, result);
        }
      } catch (err) {
        const nextRetryCount = item.retryCount + 1;
        const backoffMs = Math.min(5 * 60_000, 2000 * Math.pow(2, nextRetryCount));
        await this.repo.updateOutboxItem(item.mutationId, {
          status: 'failed',
          retryCount: nextRetryCount,
          nextRetryAt: new Date(Date.now() + backoffMs).toISOString(),
          lastError: err instanceof Error ? err.message : 'Network or RPC error',
        });
      }
    }
  }

  private async dispatchMutation(item: SyncOutboxRecord): Promise<RpcMutationResult> {
    const parsed = JSON.parse(item.payloadJson) as Record<string, unknown>;

    switch (item.operation) {
      case 'create_group': {
        return await this.gateway.createGroupWithOwner({
          mutationId: item.mutationId,
          group: parsed.group as GroupRecord,
          ownerMember: parsed.ownerMember as GroupMemberRecord,
          invite: parsed.invite as {
            id: string;
            tokenHash: string;
            codeHint: string;
            expiresAt: string;
          },
        });
      }
      case 'update_group': {
        return await this.gateway.updateGroup(
          item.mutationId,
          parsed.group as GroupRecord,
          item.expectedRevision,
          Boolean(parsed.deleted),
        );
      }
      case 'rotate_invite': {
        return await this.gateway.rotateGroupInvite(
          item.mutationId,
          parsed.invite as GroupInviteRecord,
          Boolean(parsed.revokePrevious ?? true),
        );
      }
      case 'revoke_invites': {
        return await this.gateway.revokeGroupInvites(item.mutationId, item.groupId);
      }
      case 'upsert_member': {
        return await this.gateway.upsertMember(
          item.mutationId,
          parsed.member as GroupMemberRecord,
          item.expectedRevision,
          Boolean(parsed.deleted),
        );
      }
      case 'upsert_expense': {
        const bundle: ExpenseBundle = {
          expense: parsed.expense as ExpenseBundle['expense'],
          payers: parsed.payers as ExpenseBundle['payers'],
          splits: parsed.splits as ExpenseBundle['splits'],
        };
        return await this.gateway.upsertExpense(
          item.mutationId,
          bundle,
          item.expectedRevision,
          Boolean(parsed.deleted),
        );
      }
      case 'upsert_settlement': {
        return await this.gateway.upsertSettlement(
          item.mutationId,
          parsed.settlement as SettlementRecord,
          item.expectedRevision,
          Boolean(parsed.deleted),
        );
      }
    }
  }

  private async applyServerConfirmation(
    item: SyncOutboxRecord,
    result: Extract<RpcMutationResult, { status: 'applied' }>,
  ): Promise<void> {
    if (result.group) {
      await this.repo.replaceLocalGroupFromServer(result.group);
    }
    if (result.member) {
      await this.repo.replaceLocalMemberFromServer(result.member);
    }
    if (result.expense) {
      await this.repo.replaceLocalExpenseFromServer(result.expense);
    }
    if (result.settlement) {
      await this.repo.replaceLocalSettlementFromServer(result.settlement);
    }
    if (item.operation === 'create_group' && result.group) {
      await this.repo.setMetadata(groupCursorKey(result.group.id), result.group.updatedAt);
    }
  }

  private async handleConflict(
    item: SyncOutboxRecord,
    conflict: Extract<RpcMutationResult, { status: 'conflict' }>,
  ): Promise<void> {
    const resolved = resolveSyncConflict(item, conflict);

    if (conflict.serverGroup) {
      await this.repo.replaceLocalGroupFromServer(conflict.serverGroup);
    }
    if (conflict.serverMember) {
      await this.repo.replaceLocalMemberFromServer(conflict.serverMember);
    }
    if (conflict.serverExpense) {
      await this.repo.replaceLocalExpenseFromServer(conflict.serverExpense);
    }
    if (conflict.serverSettlement) {
      await this.repo.replaceLocalSettlementFromServer(conflict.serverSettlement);
    }

    await this.repo.removeOutboxItem(item.mutationId);

    const updatedConflicts = [resolved.notice, ...this.state.conflicts].slice(0, 20);
    await this.repo.setMetadata(CONFLICTS_LOG_KEY, JSON.stringify(updatedConflicts));
    this.emitState({ conflicts: updatedConflicts });
  }

  async pullAllGroups(): Promise<void> {
    const remoteGroups = await this.gateway.listMyGroups();
    const localGroups = await this.repo.listGroups(false);
    const remoteIds = new Set(remoteGroups.map((g) => g.id));

    for (const rg of remoteGroups) {
      await this.pullGroup(rg.id);
    }

    // Also sync local active groups missing from listMyGroups if they already synced with server:
    // listMyGroups only returns non-deleted groups, so deleted groups (or removed memberships)
    // must still be pulled once to receive their tombstone from the server.
    const pendingOutbox = await this.repo.listOutbox(['pending', 'in_flight', 'failed', 'conflict']);
    const pendingCreateIds = new Set(
      pendingOutbox.filter((o) => o.operation === 'create_group').map((o) => o.groupId),
    );

    for (const local of localGroups) {
      if (remoteIds.has(local.id) || pendingCreateIds.has(local.id)) continue;
      const cursor = await this.repo.getMetadata(groupCursorKey(local.id));
      if (!cursor) continue;

      try {
        await this.pullGroup(local.id);
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (msg.includes('not authorized') || msg.includes('not found') || msg.includes('42501')) {
          const now = new Date().toISOString();
          await this.repo.replaceLocalGroupFromServer({
            ...local,
            deletedAt: local.deletedAt ?? now,
            updatedAt: now,
          });
          this.emitDataChanged();
        } else {
          throw err;
        }
      }
    }
  }

  async pullGroup(groupId: string): Promise<void> {
    const ready = await this.gateway.isReady();
    if (!ready || !this.state.isOnline) return;

    const cursorKey = groupCursorKey(groupId);
    const existingCursor = await this.repo.getMetadata(cursorKey);
    const hadPreviousCursor = Boolean(existingCursor);
    const since = existingCursor ?? EPOCH_ISO;
    const delta = await this.gateway.pullGroupDelta(groupId, since);
    await this.repo.applyAuthoritativeGroupDelta(delta);
    await this.repo.setMetadata(cursorKey, delta.serverTime);

    const freshLogs: ActivityLogRecord[] = [];
    for (const log of delta.activityLogs) {
      if (this.seenActivityIds.has(log.id)) continue;
      this.seenActivityIds.add(log.id);
      if (hadPreviousCursor) {
        freshLogs.push(log);
      }
    }
    if (this.seenActivityIds.size > 1000) {
      const keep = Array.from(this.seenActivityIds).slice(-500);
      this.seenActivityIds = new Set(keep);
    }

    if (freshLogs.length > 0) {
      const allMembers = await this.repo.listMembers(groupId, true);
      for (const listener of this.remoteActivityListeners) {
        listener({
          group: delta.group,
          members: allMembers,
          logs: freshLogs,
        });
      }
    }

    this.emitDataChanged();
  }

  async refreshRealtimeSubscription(): Promise<void> {
    if (this.realtimeUnsubscribe) {
      this.realtimeUnsubscribe();
      this.realtimeUnsubscribe = null;
    }

    const ready = await this.gateway.isReady();
    if (!ready || !this.state.isOnline) return;

    const groups = await this.repo.listGroups(false);
    const groupIds = groups.map((g) => g.id);
    if (groupIds.length === 0) return;

    this.realtimeUnsubscribe = this.gateway.subscribeToRealtime(groupIds, (changedGroupId) => {
      const existingTimer = this.debounceTimers.get(changedGroupId);
      if (existingTimer) clearTimeout(existingTimer);
      const timer = setTimeout(() => {
        this.debounceTimers.delete(changedGroupId);
        void this.pullGroup(changedGroupId).catch(() => {});
      }, 250);
      this.debounceTimers.set(changedGroupId, timer);
    });
  }

  dispose(): void {
    if (this.realtimeUnsubscribe) {
      this.realtimeUnsubscribe();
      this.realtimeUnsubscribe = null;
    }
    for (const timer of this.debounceTimers.values()) {
      clearTimeout(timer);
    }
    this.debounceTimers.clear();
  }
}

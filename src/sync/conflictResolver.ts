import type {
  ExpenseBundle,
  GroupMemberRecord,
  GroupRecord,
  SettlementRecord,
  SyncOutboxRecord,
} from '@/domain/types';

export type ConflictResolutionAction = 'accept_server' | 'accept_server_tombstone';

export interface SyncConflictNotice {
  id: string;
  entityType: SyncOutboxRecord['entityType'];
  entityId: string;
  groupId: string;
  localRevisionAttempted: number;
  serverRevision: number;
  action: ConflictResolutionAction;
  summary: string;
  detectedAt: string;
}

export interface ConflictPayload {
  serverRevision: number;
  serverGroup?: GroupRecord;
  serverMember?: GroupMemberRecord;
  serverExpense?: ExpenseBundle;
  serverSettlement?: SettlementRecord;
}

/**
 * Deterministic conflict resolution policy:
 * 1) Deletion tombstones from a newer server revision always win over stale edits.
 * 2) Authoritative server revision wins deterministically on concurrent edits so all
 *    devices converge identically without infinite outbox retry loops or silent overwrite
 *    of another user's newer commit.
 * 3) A structured SyncConflictNotice is emitted so the user can inspect what changed.
 */
export function resolveSyncConflict(
  outboxItem: SyncOutboxRecord,
  conflict: ConflictPayload,
): {
  action: ConflictResolutionAction;
  notice: SyncConflictNotice;
} {
  let deletedOnServer = false;
  let description: string = outboxItem.entityType;

  if (outboxItem.entityType === 'group' && conflict.serverGroup) {
    deletedOnServer = conflict.serverGroup.deletedAt !== null;
    description = `Group "${conflict.serverGroup.name}"`;
  } else if (outboxItem.entityType === 'member' && conflict.serverMember) {
    deletedOnServer =
      conflict.serverMember.deletedAt !== null || conflict.serverMember.status === 'removed';
    description = `Member "${conflict.serverMember.displayName}"`;
  } else if (outboxItem.entityType === 'expense' && conflict.serverExpense) {
    deletedOnServer = conflict.serverExpense.expense.deletedAt !== null;
    description = `Expense "${conflict.serverExpense.expense.description}"`;
  } else if (outboxItem.entityType === 'settlement' && conflict.serverSettlement) {
    deletedOnServer = conflict.serverSettlement.deletedAt !== null;
    description = 'Settlement';
  }

  const action: ConflictResolutionAction = deletedOnServer
    ? 'accept_server_tombstone'
    : 'accept_server';

  const summary = deletedOnServer
    ? `${description} was deleted remotely (rev ${conflict.serverRevision}). Applied remote deletion.`
    : `${description} was updated remotely to rev ${conflict.serverRevision}. Reconciled to latest server state.`;

  return {
    action,
    notice: {
      id: outboxItem.mutationId,
      entityType: outboxItem.entityType,
      entityId: outboxItem.entityId,
      groupId: outboxItem.groupId,
      localRevisionAttempted: outboxItem.expectedRevision + 1,
      serverRevision: conflict.serverRevision,
      action,
      summary,
      detectedAt: new Date().toISOString(),
    },
  };
}

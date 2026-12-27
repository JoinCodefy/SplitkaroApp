import type { BackupDataPayload, BackupImportPlan, LocalRepository } from '@/db/repository';
import { formatMoney } from '@/domain/money';
import { calculateGroupBalances } from '@/domain/settlement';
import type { GroupSnapshot } from '@/domain/types';
import {
  BACKUP_SCHEMA_VERSION,
  type BackupDocument,
  BackupDocumentSchema,
} from '@/domain/validation';
import { sha256Hex } from '@/utils/crypto';

export interface BackupImportInspection {
  document: BackupDocument;
  plan: BackupImportPlan;
  summary: {
    newCount: number;
    updateOlderCount: number;
    skippedCount: number;
    totalGroupsInFile: number;
    totalExpensesInFile: number;
  };
}

export async function createBackupDocument(repo: LocalRepository): Promise<BackupDocument> {
  const data = await repo.getAllDataForBackup();
  const payload: BackupDataPayload = {
    groups: data.groups,
    members: data.members,
    expenses: data.expenses,
    settlements: data.settlements,
    activityLogs: data.activityLogs,
    invites: data.invites,
  };
  const checksumSha256 = await sha256Hex(JSON.stringify(payload));
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    app: 'SplitKaro',
    exportedAt: new Date().toISOString(),
    checksumSha256,
    data: payload,
  };
}

export async function createGroupBackupDocument(
  repo: LocalRepository,
  groupId: string,
): Promise<BackupDocument> {
  const data = await repo.getAllDataForBackup();
  const payload: BackupDataPayload = {
    groups: data.groups.filter((g) => g.id === groupId),
    members: data.members.filter((m) => m.groupId === groupId),
    expenses: data.expenses.filter((e) => e.expense.groupId === groupId),
    settlements: data.settlements.filter((s) => s.groupId === groupId),
    activityLogs: data.activityLogs.filter((a) => a.groupId === groupId),
    invites: data.invites.filter((i) => i.groupId === groupId),
  };
  const checksumSha256 = await sha256Hex(JSON.stringify(payload));
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    app: 'SplitKaro',
    exportedAt: new Date().toISOString(),
    checksumSha256,
    data: payload,
  };
}

export async function inspectBackupJson(
  repo: LocalRepository,
  rawJson: string,
): Promise<{ ok: true; inspection: BackupImportInspection } | { ok: false; error: string }> {
  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax.' };
  }

  const parsed = BackupDocumentSchema.safeParse(parsedRaw);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      ok: false,
      error: `Invalid SplitKaro backup schema${firstIssue ? `: ${firstIssue.path.join('.')} ${firstIssue.message}` : '.'}`,
    };
  }

  const doc = parsed.data;
  const computedChecksum = await sha256Hex(JSON.stringify(doc.data));
  if (computedChecksum !== doc.checksumSha256) {
    return {
      ok: false,
      error: 'Backup checksum verification failed. File may be corrupted or modified.',
    };
  }

  const existing = await repo.getAllDataForBackup();
  const existingGroups = new Map(existing.groups.map((g) => [g.id, g]));
  const existingMembers = new Map(existing.members.map((m) => [m.id, m]));
  const existingExpenses = new Map(existing.expenses.map((e) => [e.expense.id, e.expense]));
  const existingSettlements = new Map(existing.settlements.map((s) => [s.id, s]));
  const existingLogIds = new Set(existing.activityLogs.map((a) => a.id));
  const existingInviteIds = new Set(existing.invites.map((i) => i.id));

  let newCount = 0;
  let updateOlderCount = 0;
  let skippedCount = 0;

  const groupsToUpsert: BackupImportPlan['groupsToUpsert'] = [];
  for (const g of doc.data.groups) {
    const cur = existingGroups.get(g.id);
    if (!cur) {
      newCount += 1;
      groupsToUpsert.push(g);
    } else if (g.revision > cur.revision) {
      updateOlderCount += 1;
      groupsToUpsert.push(g);
    } else {
      skippedCount += 1;
    }
  }

  const membersToUpsert: BackupImportPlan['membersToUpsert'] = [];
  for (const m of doc.data.members) {
    const cur = existingMembers.get(m.id);
    if (!cur) {
      newCount += 1;
      membersToUpsert.push(m);
    } else if (m.revision > cur.revision) {
      updateOlderCount += 1;
      membersToUpsert.push(m);
    } else {
      skippedCount += 1;
    }
  }

  const expensesToUpsert: BackupImportPlan['expensesToUpsert'] = [];
  for (const b of doc.data.expenses) {
    const cur = existingExpenses.get(b.expense.id);
    if (!cur) {
      newCount += 1;
      expensesToUpsert.push(b);
    } else if (b.expense.revision > cur.revision) {
      updateOlderCount += 1;
      expensesToUpsert.push(b);
    } else {
      skippedCount += 1;
    }
  }

  const settlementsToUpsert: BackupImportPlan['settlementsToUpsert'] = [];
  for (const s of doc.data.settlements) {
    const cur = existingSettlements.get(s.id);
    if (!cur) {
      newCount += 1;
      settlementsToUpsert.push(s);
    } else if (s.revision > cur.revision) {
      updateOlderCount += 1;
      settlementsToUpsert.push(s);
    } else {
      skippedCount += 1;
    }
  }

  const invitesToUpsert = (doc.data.invites ?? []).filter((inv) => !existingInviteIds.has(inv.id));
  const activityLogsToInsert = doc.data.activityLogs.filter((log) => !existingLogIds.has(log.id));

  return {
    ok: true,
    inspection: {
      document: doc,
      plan: {
        groupsToUpsert,
        membersToUpsert,
        expensesToUpsert,
        settlementsToUpsert,
        activityLogsToInsert,
        invitesToUpsert,
      },
      summary: {
        newCount,
        updateOlderCount,
        skippedCount,
        totalGroupsInFile: doc.data.groups.length,
        totalExpensesInFile: doc.data.expenses.length,
      },
    },
  };
}

export function generateGroupTextReport(snapshot: GroupSnapshot): string {
  const { group, members, expenses, settlements } = snapshot;
  const report = calculateGroupBalances(group.currency, members, expenses, settlements);
  const memberName = (id: string) =>
    members.find((m) => m.id === id)?.displayName ?? 'Member';

  const lines: string[] = [
    `SplitKaro Group Report: ${group.name}`,
    `Type: ${group.type.toUpperCase()} | Currency: ${group.currency}`,
    `Total Group Expenses: ${formatMoney(report.totalGroupExpensesMinor, group.currency)}`,
    `Total Recorded Settlements: ${formatMoney(report.totalRecordedSettlementsMinor, group.currency)}`,
    '',
    '--- Member Balances ---',
  ];

  for (const b of report.memberBalances) {
    const status =
      b.netBalanceMinor > 0
        ? `gets back ${formatMoney(b.netBalanceMinor, group.currency)}`
        : b.netBalanceMinor < 0
          ? `owes ${formatMoney(Math.abs(b.netBalanceMinor), group.currency)}`
          : 'settled up';
    lines.push(
      `• ${b.displayName}: paid ${formatMoney(b.totalPaidMinor, group.currency)}, share ${formatMoney(b.totalShareMinor, group.currency)} -> ${status}`,
    );
  }

  lines.push('', '--- Suggested Settlements ---');
  if (report.suggestedSettlements.length === 0) {
    lines.push('All settled up!');
  } else {
    for (const s of report.suggestedSettlements) {
      lines.push(
        `• ${s.fromDisplayName} pays ${s.toDisplayName} ${formatMoney(s.amountMinor, group.currency)}`,
      );
    }
  }

  lines.push('', `--- Expenses (${expenses.length}) ---`);
  for (const bundle of expenses) {
    const e = bundle.expense;
    lines.push(
      `• ${e.expenseDate} | ${e.description} | ${formatMoney(e.amountMinor, group.currency)} | Paid by ${memberName(e.paidByMemberId)} [${e.splitMethod}]`,
    );
  }

  return lines.join('\n');
}

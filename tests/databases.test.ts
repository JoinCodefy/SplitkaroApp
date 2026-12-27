import initSqlJs, { type Database } from 'sql.js';
import { describe, expect, it } from 'vitest';
import { DexieRepository } from '@/db/dexie/DexieRepository';
import { SafeWebRepository } from '@/db/getLocalRepository.web';
import { InMemoryRepository } from '@/db/memory/InMemoryRepository';
import type { LocalRepository } from '@/db/repository';
import { type SqlBindParam, type SqlDriver, SqliteRepository } from '@/db/sqlite/SqliteRepository';
import { generateInviteTokenPair, generateUuid } from '@/utils/crypto';

class SqlJsDriver implements SqlDriver {
  private inTransaction = false;

  constructor(private readonly db: Database) {}

  async execAsync(source: string): Promise<void> {
    this.db.run(source);
  }

  async runAsync(source: string, params: SqlBindParam[] = []): Promise<{ changes: number }> {
    this.db.run(source, params);
    return { changes: this.db.getRowsModified() };
  }

  async getAllAsync<T>(source: string, params: SqlBindParam[] = []): Promise<T[]> {
    const stmt = this.db.prepare(source);
    try {
      stmt.bind(params);
      const rows: T[] = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as T);
      }
      return rows;
    } finally {
      stmt.free();
    }
  }

  async getFirstAsync<T>(source: string, params: SqlBindParam[] = []): Promise<T | null> {
    const rows = await this.getAllAsync<T>(source, params);
    return rows[0] ?? null;
  }

  async withTransactionAsync(task: () => Promise<void>): Promise<void> {
    if (this.inTransaction) {
      await task();
      return;
    }
    this.db.run('BEGIN TRANSACTION;');
    this.inTransaction = true;
    try {
      await task();
      this.db.run('COMMIT;');
    } catch (err) {
      this.db.run('ROLLBACK;');
      throw err;
    } finally {
      this.inTransaction = false;
    }
  }
}

async function runRepositoryContractSuite(label: string, createRepo: () => Promise<LocalRepository>) {
  describe(`LocalRepository Contract (${label})`, () => {
    it('runs migrations cleanly and persists offline group, members, expense, settlement, and outbox atomically', async () => {
      const repo = await createRepo();
      await repo.init();
      expect(await repo.getSchemaVersion()).toBeGreaterThanOrEqual(3);

      const userId = generateUuid();
      const groupId = generateUuid();
      const ownerMemberId = generateUuid();
      const friendId = generateUuid();
      const inviteId = generateUuid();
      const pair = await generateInviteTokenPair();

      const created = await repo.createGroupOfflineFirst({
        groupId,
        name: 'Manali Roadtrip',
        type: 'trip',
        currency: 'INR',
        ownerUserId: userId,
        ownerMemberId,
        ownerDisplayName: 'Nitin',
        ownerMemberCount: 3,
        allowMemberEditAll: true,
        inviteId,
        inviteTokenHash: pair.tokenHash,
        inviteRawTokenLocal: pair.rawToken,
        inviteCodeHint: pair.codeHint,
        inviteExpiresAt: '2027-01-31T00:00:00.000Z',
        initialFriendNames: [{ memberId: friendId, displayName: 'Aarav', memberCount: 4 }],
      });

      expect(created.group.name).toBe('Manali Roadtrip');
      const groups = await repo.listGroups();
      expect(groups).toHaveLength(1);
      const members = await repo.listMembers(groupId);
      expect(members).toHaveLength(2);
      expect(members.find((m) => m.id === ownerMemberId)?.memberCount).toBe(3);
      expect(members.find((m) => m.id === friendId)?.memberCount).toBe(4);

      // Offline expense creation
      const expId = generateUuid();
      const now = new Date().toISOString();
      await repo.upsertExpenseLocal(
        {
          expense: {
            id: expId,
            groupId,
            description: 'Highway Dhaba Lunch',
            amountMinor: 120000,
            currency: 'INR',
            paidByMemberId: ownerMemberId,
            createdByUserId: userId,
            category: 'food',
            expenseDate: '2026-12-27',
            notes: 'Parathas and chai',
            receiptRef: null,
            splitMethod: 'equal',
            revision: 1,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
          },
          payers: [
            {
              id: generateUuid(),
              expenseId: expId,
              groupId,
              memberId: ownerMemberId,
              amountMinor: 120000,
            },
          ],
          splits: [
            {
              id: generateUuid(),
              expenseId: expId,
              groupId,
              memberId: ownerMemberId,
              owedMinor: 60000,
              shareValue: 1,
              included: true,
            },
            {
              id: generateUuid(),
              expenseId: expId,
              groupId,
              memberId: friendId,
              owedMinor: 60000,
              shareValue: 1,
              included: true,
            },
          ],
        },
        true,
        userId,
        ownerMemberId,
      );

      const expenses = await repo.listExpenses(groupId);
      expect(expenses).toHaveLength(1);
      expect(expenses[0].expense.amountMinor).toBe(120000);
      expect(expenses[0].splits).toHaveLength(2);

      // Soft delete leaves tombstone in includeDeleted=true and hides from active list
      await repo.softDeleteExpenseLocal(expId, userId, ownerMemberId);
      expect(await repo.listExpenses(groupId, false)).toHaveLength(0);
      const withDeleted = await repo.listExpenses(groupId, true);
      expect(withDeleted).toHaveLength(1);
      expect(withDeleted[0].expense.deletedAt).not.toBeNull();
      expect(withDeleted[0].expense.revision).toBe(2);

      const outbox = await repo.listOutbox(['pending']);
      // create_group + friend member + create expense + delete expense
      expect(outbox.length).toBe(4);
      const logs = await repo.listActivityLogs(groupId);
      expect(logs.length).toBeGreaterThanOrEqual(3);
    });
  });
}

void runRepositoryContractSuite('Dexie IndexedDB', async () => {
  return new DexieRepository(`test_dexie_${generateUuid()}`);
});

void runRepositoryContractSuite('SQLite Migrations & Driver', async () => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  return new SqliteRepository(new SqlJsDriver(db));
});

void runRepositoryContractSuite('InMemory Fallback Repository', async () => {
  return new InMemoryRepository();
});

describe('SafeWebRepository IndexedDB Fallback', () => {
  it('falls back cleanly without throwing MissingAPIError when indexedDB is unavailable', async () => {
    const originalIndexedDb = globalThis.indexedDB;
    Object.defineProperty(globalThis, 'indexedDB', {
      value: undefined,
      configurable: true,
      writable: true,
    });
    try {
      const repo = new SafeWebRepository();
      await repo.init();
      await repo.setMetadata('fallback_check', 'ok');
      expect(await repo.getMetadata('fallback_check')).toBe('ok');
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', {
        value: originalIndexedDb,
        configurable: true,
        writable: true,
      });
    }
  });
});

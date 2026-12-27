import * as SQLite from 'expo-sqlite';
import type { LocalRepository } from './repository';
import { SqliteRepository, type SqlBindParam, type SqlDriver } from './sqlite/SqliteRepository';

class ExpoSqliteDriver implements SqlDriver {
  private dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;
  private activeTxn: SQLite.SQLiteDatabase | null = null;
  private txChain: Promise<void> = Promise.resolve();

  private getDb(): Promise<SQLite.SQLiteDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = SQLite.openDatabaseAsync('splitkaro.db');
    }
    return this.dbPromise;
  }

  private async getRunner(): Promise<SQLite.SQLiteDatabase> {
    if (this.activeTxn) {
      return this.activeTxn;
    }
    return this.getDb();
  }

  async execAsync(source: string): Promise<void> {
    const db = await this.getRunner();
    await db.execAsync(source);
  }

  async runAsync(source: string, params: SqlBindParam[] = []): Promise<{ changes: number }> {
    const db = await this.getRunner();
    const res = await db.runAsync(source, params);
    return { changes: res.changes };
  }

  async getAllAsync<T>(source: string, params: SqlBindParam[] = []): Promise<T[]> {
    const db = await this.getRunner();
    return await db.getAllAsync<T>(source, params);
  }

  async getFirstAsync<T>(source: string, params: SqlBindParam[] = []): Promise<T | null> {
    const db = await this.getRunner();
    return await db.getFirstAsync<T>(source, params);
  }

  async withTransactionAsync(task: () => Promise<void>): Promise<void> {
    const prev = this.txChain;
    let release!: () => void;
    this.txChain = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;

    try {
      const db = await this.getDb();
      await db.withExclusiveTransactionAsync(async (txn) => {
        this.activeTxn = txn as unknown as SQLite.SQLiteDatabase;
        try {
          await task();
        } finally {
          this.activeTxn = null;
        }
      });
    } finally {
      release();
    }
  }
}

let cachedRepo: LocalRepository | null = null;

export function getLocalRepository(): LocalRepository {
  if (!cachedRepo) {
    cachedRepo = new SqliteRepository(new ExpoSqliteDriver());
  }
  return cachedRepo;
}

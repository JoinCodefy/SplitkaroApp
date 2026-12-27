export interface SqlMigration {
  version: number;
  name: string;
  statements: string[];
}

export const SQLITE_MIGRATIONS: SqlMigration[] = [
  {
    version: 1,
    name: 'initial_splitkaro_schema',
    statements: [
      `CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS groups (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        currency TEXT NOT NULL,
        owner_user_id TEXT NOT NULL,
        allow_member_edit_all INTEGER NOT NULL DEFAULT 1,
        revision INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );`,
      `CREATE TABLE IF NOT EXISTS group_invites (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL,
        raw_token_local TEXT,
        code_hint TEXT NOT NULL,
        created_by_user_id TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        revoked_at TEXT,
        max_uses INTEGER NOT NULL DEFAULT 100,
        use_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS group_members (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        user_id TEXT,
        display_name TEXT NOT NULL,
        role TEXT NOT NULL,
        status TEXT NOT NULL,
        revision INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );`,
      `CREATE TABLE IF NOT EXISTS expenses (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        description TEXT NOT NULL,
        amount_minor INTEGER NOT NULL,
        currency TEXT NOT NULL,
        paid_by_member_id TEXT NOT NULL,
        created_by_user_id TEXT NOT NULL,
        category TEXT NOT NULL,
        expense_date TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        receipt_ref TEXT,
        split_method TEXT NOT NULL,
        revision INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );`,
      `CREATE TABLE IF NOT EXISTS expense_payers (
        id TEXT PRIMARY KEY,
        expense_id TEXT NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
        group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        member_id TEXT NOT NULL,
        amount_minor INTEGER NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS expense_splits (
        id TEXT PRIMARY KEY,
        expense_id TEXT NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
        group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        member_id TEXT NOT NULL,
        owed_minor INTEGER NOT NULL,
        share_value INTEGER NOT NULL DEFAULT 0,
        included INTEGER NOT NULL DEFAULT 1
      );`,
      `CREATE TABLE IF NOT EXISTS settlements (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        from_member_id TEXT NOT NULL,
        to_member_id TEXT NOT NULL,
        amount_minor INTEGER NOT NULL,
        currency TEXT NOT NULL,
        settled_at TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        created_by_user_id TEXT NOT NULL,
        revision INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );`,
      `CREATE TABLE IF NOT EXISTS activity_logs (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        actor_user_id TEXT NOT NULL,
        actor_member_id TEXT,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        payload_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS sync_outbox (
        mutation_id TEXT PRIMARY KEY,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        group_id TEXT NOT NULL,
        operation TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        expected_revision INTEGER NOT NULL,
        status TEXT NOT NULL,
        retry_count INTEGER NOT NULL DEFAULT 0,
        next_retry_at TEXT NOT NULL,
        last_error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS sync_metadata (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
    ],
  },
  {
    version: 2,
    name: 'indexes_for_queries_and_sync',
    statements: [
      `CREATE INDEX IF NOT EXISTS idx_sqlite_members_group ON group_members(group_id, status, deleted_at);`,
      `CREATE INDEX IF NOT EXISTS idx_sqlite_expenses_group_date ON expenses(group_id, expense_date DESC);`,
      `CREATE INDEX IF NOT EXISTS idx_sqlite_payers_expense ON expense_payers(expense_id);`,
      `CREATE INDEX IF NOT EXISTS idx_sqlite_splits_expense ON expense_splits(expense_id);`,
      `CREATE INDEX IF NOT EXISTS idx_sqlite_settlements_group ON settlements(group_id, settled_at DESC);`,
      `CREATE INDEX IF NOT EXISTS idx_sqlite_activity_group ON activity_logs(group_id, created_at DESC);`,
      `CREATE INDEX IF NOT EXISTS idx_sqlite_outbox_status ON sync_outbox(status, next_retry_at, created_at);`,
    ],
  },
  {
    version: 3,
    name: 'add_member_count_to_group_members',
    statements: [
      `ALTER TABLE group_members ADD COLUMN member_count INTEGER NOT NULL DEFAULT 1;`,
    ],
  },
];

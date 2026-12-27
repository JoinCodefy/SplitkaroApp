-- SplitKaro Initial PostgreSQL Schema
-- All monetary amounts are stored as BIGINT integer minor currency units (e.g. paise for INR).

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS public.groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  type text NOT NULL CHECK (type IN ('friends', 'family', 'trip', 'couple', 'home', 'other')),
  currency text NOT NULL DEFAULT 'INR' CHECK (currency IN ('INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'JPY')),
  owner_user_id uuid NOT NULL REFERENCES auth.users(id),
  allow_member_edit_all boolean NOT NULL DEFAULT true,
  revision bigint NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.group_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id),
  display_name text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 60),
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'removed')),
  revision bigint NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_group_members_active_user
  ON public.group_members (group_id, user_id)
  WHERE user_id IS NOT NULL AND status = 'active' AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_group_members_group_updated
  ON public.group_members (group_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_group_members_user_id
  ON public.group_members (user_id)
  WHERE user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.group_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  code_hint text NOT NULL CHECK (char_length(code_hint) BETWEEN 4 AND 16),
  created_by_user_id uuid NOT NULL REFERENCES auth.users(id),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  max_uses integer NOT NULL DEFAULT 100 CHECK (max_uses > 0),
  use_count integer NOT NULL DEFAULT 0 CHECK (use_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_group_invites_group_active
  ON public.group_invites (group_id, revoked_at, expires_at);

CREATE TABLE IF NOT EXISTS public.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 1 AND 160),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency IN ('INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'JPY')),
  paid_by_member_id uuid NOT NULL REFERENCES public.group_members(id),
  created_by_user_id uuid NOT NULL REFERENCES auth.users(id),
  category text NOT NULL CHECK (category IN ('food', 'hotel', 'transport', 'petrol', 'shopping', 'entertainment', 'groceries', 'bills', 'other')),
  expense_date date NOT NULL,
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 1000),
  receipt_ref text CHECK (receipt_ref IS NULL OR char_length(receipt_ref) <= 500),
  split_method text NOT NULL CHECK (split_method IN ('equal', 'unequal', 'percentage', 'shares', 'exact')),
  revision bigint NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_expenses_group_updated
  ON public.expenses (group_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_expenses_group_date
  ON public.expenses (group_id, expense_date DESC)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.expense_payers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id uuid NOT NULL REFERENCES public.expenses(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.group_members(id),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  UNIQUE (expense_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_expense_payers_group
  ON public.expense_payers (group_id, expense_id);

CREATE TABLE IF NOT EXISTS public.expense_splits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id uuid NOT NULL REFERENCES public.expenses(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.group_members(id),
  owed_minor bigint NOT NULL CHECK (owed_minor >= 0),
  share_value bigint NOT NULL DEFAULT 0 CHECK (share_value >= 0),
  included boolean NOT NULL DEFAULT true,
  UNIQUE (expense_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_expense_splits_group
  ON public.expense_splits (group_id, expense_id);

CREATE TABLE IF NOT EXISTS public.settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  from_member_id uuid NOT NULL REFERENCES public.group_members(id),
  to_member_id uuid NOT NULL REFERENCES public.group_members(id),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency IN ('INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'JPY')),
  settled_at timestamptz NOT NULL DEFAULT now(),
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 500),
  created_by_user_id uuid NOT NULL REFERENCES auth.users(id),
  revision bigint NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CHECK (from_member_id <> to_member_id)
);

CREATE INDEX IF NOT EXISTS idx_settlements_group_updated
  ON public.settlements (group_id, updated_at);

CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  actor_user_id uuid NOT NULL REFERENCES auth.users(id),
  actor_member_id uuid REFERENCES public.group_members(id),
  action text NOT NULL CHECK (char_length(btrim(action)) BETWEEN 1 AND 80),
  entity_type text NOT NULL CHECK (entity_type IN ('group', 'member', 'invite', 'expense', 'settlement')),
  entity_id uuid NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_group_created
  ON public.activity_logs (group_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.sync_metadata (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_id text NOT NULL CHECK (char_length(device_id) BETWEEN 1 AND 128),
  group_id uuid REFERENCES public.groups(id) ON DELETE CASCADE,
  last_pulled_at timestamptz NOT NULL DEFAULT now(),
  cursor_updated_at timestamptz NOT NULL DEFAULT to_timestamp(0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, device_id, group_id)
);

CREATE TABLE IF NOT EXISTS public.processed_client_mutations (
  mutation_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  result_status text NOT NULL,
  result_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_processed_mutations_group
  ON public.processed_client_mutations (group_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.invite_rate_limits (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  window_bucket timestamptz NOT NULL,
  attempt_count integer NOT NULL DEFAULT 1 CHECK (attempt_count >= 1),
  PRIMARY KEY (user_id, window_bucket)
);

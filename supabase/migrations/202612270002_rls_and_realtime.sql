-- SplitKaro Row Level Security, Helper Predicates, and Realtime Publication

CREATE OR REPLACE FUNCTION public.is_group_member(p_group_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.group_members gm
    WHERE gm.group_id = p_group_id
      AND gm.user_id = p_user_id
      AND gm.status = 'active'
      AND gm.deleted_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.is_group_admin(p_group_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.group_members gm
    WHERE gm.group_id = p_group_id
      AND gm.user_id = p_user_id
      AND gm.role IN ('owner', 'admin')
      AND gm.status = 'active'
      AND gm.deleted_at IS NULL
  );
$$;

REVOKE ALL ON FUNCTION public.is_group_member(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_group_member(uuid, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.is_group_admin(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_group_admin(uuid, uuid) TO authenticated;

-- Enable RLS on every table
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_payers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_metadata ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.processed_client_mutations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invite_rate_limits ENABLE ROW LEVEL SECURITY;

-- Strict SELECT policies: only active members of a group can see that group's records.
CREATE POLICY groups_select_member ON public.groups
  FOR SELECT TO authenticated
  USING (public.is_group_member(id, auth.uid()));

CREATE POLICY group_members_select_member ON public.group_members
  FOR SELECT TO authenticated
  USING (public.is_group_member(group_id, auth.uid()));

CREATE POLICY group_invites_select_admin ON public.group_invites
  FOR SELECT TO authenticated
  USING (public.is_group_admin(group_id, auth.uid()));

CREATE POLICY expenses_select_member ON public.expenses
  FOR SELECT TO authenticated
  USING (public.is_group_member(group_id, auth.uid()));

CREATE POLICY expense_payers_select_member ON public.expense_payers
  FOR SELECT TO authenticated
  USING (public.is_group_member(group_id, auth.uid()));

CREATE POLICY expense_splits_select_member ON public.expense_splits
  FOR SELECT TO authenticated
  USING (public.is_group_member(group_id, auth.uid()));

CREATE POLICY settlements_select_member ON public.settlements
  FOR SELECT TO authenticated
  USING (public.is_group_member(group_id, auth.uid()));

CREATE POLICY activity_logs_select_member ON public.activity_logs
  FOR SELECT TO authenticated
  USING (public.is_group_member(group_id, auth.uid()));

-- User-scoped sync_metadata policies
CREATE POLICY sync_metadata_select_own ON public.sync_metadata
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY sync_metadata_insert_own ON public.sync_metadata
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND (group_id IS NULL OR public.is_group_member(group_id, auth.uid()))
  );

CREATE POLICY sync_metadata_update_own ON public.sync_metadata
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND (group_id IS NULL OR public.is_group_member(group_id, auth.uid()))
  );

-- Note: No direct INSERT/UPDATE/DELETE policies are granted on groups, group_members,
-- group_invites, expenses, expense_payers, expense_splits, settlements, activity_logs,
-- processed_client_mutations, or invite_rate_limits!
-- All mutations MUST go through authorized SECURITY DEFINER RPC functions that enforce
-- membership, roles, invite validation, rate limits, idempotency, atomic splits, and revisions.

-- Enable Supabase Realtime on replicated tables
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.groups;
    EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.group_members;
    EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.expenses;
    EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.settlements;
    EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.activity_logs;
    EXCEPTION WHEN duplicate_object THEN NULL; END;
  END IF;
END $$;

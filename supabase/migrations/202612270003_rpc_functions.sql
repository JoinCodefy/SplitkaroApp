-- SplitKaro Secure RPC Functions
-- Every mutation executes inside a single PostgreSQL transaction with:
-- 1) Authentication & active group membership / role verification
-- 2) Mutation idempotency via processed_client_mutations
-- 3) Optimistic concurrency control via revision numbers
-- 4) Server-side invariant checks (splits & payers sum exactly to amount_minor)
-- 5) Automatic audit trail in activity_logs

-- 1. Create group with owner & initial invite hash (supports offline-first UUIDs)
CREATE OR REPLACE FUNCTION public.create_group_with_owner_rpc(
  p_mutation_id uuid,
  p_group_id uuid,
  p_name text,
  p_type text,
  p_currency text,
  p_owner_member_id uuid,
  p_owner_display_name text,
  p_allow_member_edit_all boolean DEFAULT true,
  p_invite_id uuid DEFAULT NULL,
  p_invite_token_hash text DEFAULT NULL,
  p_invite_code_hint text DEFAULT NULL,
  p_invite_expires_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing_result jsonb;
  v_group public.groups%ROWTYPE;
  v_member public.group_members%ROWTYPE;
  v_invite public.group_invites%ROWTYPE;
  v_result jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT result_payload INTO v_existing_result
  FROM public.processed_client_mutations
  WHERE mutation_id = p_mutation_id AND user_id = v_user_id;

  IF v_existing_result IS NOT NULL THEN
    RETURN v_existing_result;
  END IF;

  IF EXISTS (SELECT 1 FROM public.groups WHERE id = p_group_id) THEN
    IF public.is_group_member(p_group_id, v_user_id) THEN
      SELECT * INTO v_group FROM public.groups WHERE id = p_group_id;
      SELECT * INTO v_member FROM public.group_members
      WHERE group_id = p_group_id AND user_id = v_user_id AND status = 'active' AND deleted_at IS NULL
      LIMIT 1;
      v_result := jsonb_build_object(
        'status', 'applied',
        'group', to_jsonb(v_group),
        'member', to_jsonb(v_member)
      );
      INSERT INTO public.processed_client_mutations(mutation_id, user_id, group_id, entity_type, entity_id, result_status, result_payload)
      VALUES (p_mutation_id, v_user_id, p_group_id, 'group', p_group_id, 'applied', v_result)
      ON CONFLICT (mutation_id) DO NOTHING;
      RETURN v_result;
    ELSE
      RAISE EXCEPTION 'Group ID already exists' USING ERRCODE = '23505';
    END IF;
  END IF;

  INSERT INTO public.groups (id, name, type, currency, owner_user_id, allow_member_edit_all, revision)
  VALUES (p_group_id, btrim(p_name), p_type, p_currency, v_user_id, COALESCE(p_allow_member_edit_all, true), 1)
  RETURNING * INTO v_group;

  INSERT INTO public.group_members (id, group_id, user_id, display_name, role, status, revision)
  VALUES (p_owner_member_id, p_group_id, v_user_id, btrim(p_owner_display_name), 'owner', 'active', 1)
  RETURNING * INTO v_member;

  IF p_invite_id IS NOT NULL AND p_invite_token_hash IS NOT NULL THEN
    INSERT INTO public.group_invites (
      id, group_id, token_hash, code_hint, created_by_user_id, expires_at
    )
    VALUES (
      p_invite_id,
      p_group_id,
      p_invite_token_hash,
      COALESCE(NULLIF(btrim(p_invite_code_hint), ''), right(p_invite_token_hash, 6)),
      v_user_id,
      COALESCE(p_invite_expires_at, now() + interval '30 days')
    )
    RETURNING * INTO v_invite;
  END IF;

  INSERT INTO public.activity_logs (group_id, actor_user_id, actor_member_id, action, entity_type, entity_id, payload)
  VALUES (
    p_group_id,
    v_user_id,
    v_member.id,
    'group_created',
    'group',
    p_group_id,
    jsonb_build_object('name', v_group.name, 'currency', v_group.currency, 'type', v_group.type)
  );

  v_result := jsonb_build_object(
    'status', 'applied',
    'group', to_jsonb(v_group),
    'member', to_jsonb(v_member),
    'invite', CASE WHEN v_invite.id IS NOT NULL THEN to_jsonb(v_invite) ELSE NULL END
  );

  INSERT INTO public.processed_client_mutations(mutation_id, user_id, group_id, entity_type, entity_id, result_status, result_payload)
  VALUES (p_mutation_id, v_user_id, p_group_id, 'group', p_group_id, 'applied', v_result);

  RETURN v_result;
END;
$$;

-- 2. Update group settings or soft-delete group (admin/owner only)
CREATE OR REPLACE FUNCTION public.update_group_rpc(
  p_mutation_id uuid,
  p_group_id uuid,
  p_name text,
  p_type text,
  p_currency text,
  p_allow_member_edit_all boolean,
  p_expected_revision bigint,
  p_deleted boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing_result jsonb;
  v_current public.groups%ROWTYPE;
  v_actor_member_id uuid;
  v_result jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT result_payload INTO v_existing_result
  FROM public.processed_client_mutations
  WHERE mutation_id = p_mutation_id AND user_id = v_user_id;
  IF v_existing_result IS NOT NULL THEN
    RETURN v_existing_result;
  END IF;

  IF NOT public.is_group_admin(p_group_id, v_user_id) THEN
    RAISE EXCEPTION 'Only group owner or admin can modify group settings' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_current FROM public.groups WHERE id = p_group_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Group not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_current.revision <> p_expected_revision THEN
    RETURN jsonb_build_object(
      'status', 'conflict',
      'server_revision', v_current.revision,
      'server_record', to_jsonb(v_current)
    );
  END IF;

  SELECT id INTO v_actor_member_id
  FROM public.group_members
  WHERE group_id = p_group_id AND user_id = v_user_id AND status = 'active' AND deleted_at IS NULL
  LIMIT 1;

  UPDATE public.groups
  SET
    name = btrim(p_name),
    type = p_type,
    currency = p_currency,
    allow_member_edit_all = p_allow_member_edit_all,
    deleted_at = CASE WHEN p_deleted THEN COALESCE(deleted_at, now()) ELSE NULL END,
    revision = v_current.revision + 1,
    updated_at = now()
  WHERE id = p_group_id
  RETURNING * INTO v_current;

  INSERT INTO public.activity_logs (group_id, actor_user_id, actor_member_id, action, entity_type, entity_id, payload)
  VALUES (
    p_group_id,
    v_user_id,
    v_actor_member_id,
    CASE WHEN p_deleted THEN 'group_deleted' ELSE 'group_updated' END,
    'group',
    p_group_id,
    jsonb_build_object('name', v_current.name, 'type', v_current.type, 'currency', v_current.currency)
  );

  v_result := jsonb_build_object('status', 'applied', 'group', to_jsonb(v_current));

  INSERT INTO public.processed_client_mutations(mutation_id, user_id, group_id, entity_type, entity_id, result_status, result_payload)
  VALUES (p_mutation_id, v_user_id, p_group_id, 'group', p_group_id, 'applied', v_result);

  RETURN v_result;
END;
$$;

-- 3. Rotate or create an invite (admin/owner only)
CREATE OR REPLACE FUNCTION public.rotate_group_invite_rpc(
  p_mutation_id uuid,
  p_group_id uuid,
  p_invite_id uuid,
  p_token_hash text,
  p_code_hint text,
  p_expires_at timestamptz DEFAULT NULL,
  p_revoke_previous boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing_result jsonb;
  v_actor_member_id uuid;
  v_invite public.group_invites%ROWTYPE;
  v_result jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT result_payload INTO v_existing_result
  FROM public.processed_client_mutations
  WHERE mutation_id = p_mutation_id AND user_id = v_user_id;
  IF v_existing_result IS NOT NULL THEN
    RETURN v_existing_result;
  END IF;

  IF NOT public.is_group_admin(p_group_id, v_user_id) THEN
    RAISE EXCEPTION 'Only group owner or admin can manage invites' USING ERRCODE = '42501';
  END IF;

  IF p_revoke_previous THEN
    UPDATE public.group_invites
    SET revoked_at = now()
    WHERE group_id = p_group_id AND revoked_at IS NULL;
  END IF;

  INSERT INTO public.group_invites (id, group_id, token_hash, code_hint, created_by_user_id, expires_at)
  VALUES (
    p_invite_id,
    p_group_id,
    p_token_hash,
    btrim(p_code_hint),
    v_user_id,
    COALESCE(p_expires_at, now() + interval '30 days')
  )
  RETURNING * INTO v_invite;

  SELECT id INTO v_actor_member_id
  FROM public.group_members
  WHERE group_id = p_group_id AND user_id = v_user_id AND status = 'active' AND deleted_at IS NULL
  LIMIT 1;

  INSERT INTO public.activity_logs (group_id, actor_user_id, actor_member_id, action, entity_type, entity_id, payload)
  VALUES (
    p_group_id,
    v_user_id,
    v_actor_member_id,
    'invite_rotated',
    'invite',
    v_invite.id,
    jsonb_build_object('code_hint', v_invite.code_hint, 'expires_at', v_invite.expires_at)
  );

  v_result := jsonb_build_object('status', 'applied', 'invite', to_jsonb(v_invite));

  INSERT INTO public.processed_client_mutations(mutation_id, user_id, group_id, entity_type, entity_id, result_status, result_payload)
  VALUES (p_mutation_id, v_user_id, p_group_id, 'invite', v_invite.id, 'applied', v_result);

  RETURN v_result;
END;
$$;

-- 4. Revoke all active invites for a group (admin/owner only)
CREATE OR REPLACE FUNCTION public.revoke_group_invites_rpc(
  p_mutation_id uuid,
  p_group_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing_result jsonb;
  v_actor_member_id uuid;
  v_revoked_count integer := 0;
  v_result jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT result_payload INTO v_existing_result
  FROM public.processed_client_mutations
  WHERE mutation_id = p_mutation_id AND user_id = v_user_id;
  IF v_existing_result IS NOT NULL THEN
    RETURN v_existing_result;
  END IF;

  IF NOT public.is_group_admin(p_group_id, v_user_id) THEN
    RAISE EXCEPTION 'Only group owner or admin can revoke invites' USING ERRCODE = '42501';
  END IF;

  UPDATE public.group_invites
  SET revoked_at = now()
  WHERE group_id = p_group_id AND revoked_at IS NULL;
  GET DIAGNOSTICS v_revoked_count = ROW_COUNT;

  SELECT id INTO v_actor_member_id
  FROM public.group_members
  WHERE group_id = p_group_id AND user_id = v_user_id AND status = 'active' AND deleted_at IS NULL
  LIMIT 1;

  INSERT INTO public.activity_logs (group_id, actor_user_id, actor_member_id, action, entity_type, entity_id, payload)
  VALUES (
    p_group_id,
    v_user_id,
    v_actor_member_id,
    'invites_revoked',
    'invite',
    p_group_id,
    jsonb_build_object('revoked_count', v_revoked_count)
  );

  v_result := jsonb_build_object('status', 'applied', 'revoked_count', v_revoked_count);

  INSERT INTO public.processed_client_mutations(mutation_id, user_id, group_id, entity_type, entity_id, result_status, result_payload)
  VALUES (p_mutation_id, v_user_id, p_group_id, 'invite', p_group_id, 'applied', v_result);

  RETURN v_result;
END;
$$;

-- 5. Join group by invite token (rate-limited, validates token hash, expiry, revocation)
CREATE OR REPLACE FUNCTION public.join_group_by_invite_rpc(
  p_raw_token text,
  p_display_name text,
  p_member_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_bucket timestamptz := date_trunc('minute', now()) - ((EXTRACT(MINUTE FROM now())::int % 5) * interval '1 minute');
  v_attempts integer;
  v_token_hash text;
  v_invite public.group_invites%ROWTYPE;
  v_group public.groups%ROWTYPE;
  v_member public.group_members%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_raw_token IS NULL OR char_length(btrim(p_raw_token)) < 12 THEN
    RAISE EXCEPTION 'Invalid invitation token format' USING ERRCODE = '22023';
  END IF;

  -- Enforce per-user rate limit: max 15 join attempts per 5-minute window
  INSERT INTO public.invite_rate_limits (user_id, window_bucket, attempt_count)
  VALUES (v_user_id, v_bucket, 1)
  ON CONFLICT (user_id, window_bucket)
  DO UPDATE SET attempt_count = public.invite_rate_limits.attempt_count + 1
  RETURNING attempt_count INTO v_attempts;

  IF v_attempts > 15 THEN
    RAISE EXCEPTION 'Too many invite attempts. Please wait a few minutes.' USING ERRCODE = 'P0001';
  END IF;

  v_token_hash := encode(extensions.digest(btrim(p_raw_token), 'sha256'), 'hex');

  SELECT * INTO v_invite
  FROM public.group_invites
  WHERE token_hash = v_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found or invalid' USING ERRCODE = 'P0002';
  END IF;

  IF v_invite.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation link has been revoked' USING ERRCODE = '42501';
  END IF;

  IF v_invite.expires_at < now() THEN
    RAISE EXCEPTION 'Invitation link has expired' USING ERRCODE = '42501';
  END IF;

  IF v_invite.use_count >= v_invite.max_uses THEN
    RAISE EXCEPTION 'Invitation usage limit reached' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_group
  FROM public.groups
  WHERE id = v_invite.group_id AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Group no longer exists' USING ERRCODE = 'P0002';
  END IF;

  -- Return existing active membership if already a member
  SELECT * INTO v_member
  FROM public.group_members
  WHERE group_id = v_group.id AND user_id = v_user_id AND status = 'active' AND deleted_at IS NULL
  LIMIT 1;

  IF NOT FOUND THEN
    INSERT INTO public.group_members (id, group_id, user_id, display_name, role, status, revision)
    VALUES (
      COALESCE(p_member_id, gen_random_uuid()),
      v_group.id,
      v_user_id,
      COALESCE(NULLIF(btrim(p_display_name), ''), 'Guest'),
      'member',
      'active',
      1
    )
    RETURNING * INTO v_member;

    UPDATE public.group_invites
    SET use_count = use_count + 1
    WHERE id = v_invite.id;

    INSERT INTO public.activity_logs (group_id, actor_user_id, actor_member_id, action, entity_type, entity_id, payload)
    VALUES (
      v_group.id,
      v_user_id,
      v_member.id,
      'member_joined',
      'member',
      v_member.id,
      jsonb_build_object('display_name', v_member.display_name)
    );
  END IF;

  RETURN jsonb_build_object(
    'status', 'joined',
    'group', to_jsonb(v_group),
    'member', to_jsonb(v_member)
  );
END;
$$;

-- 6. Add, rename, change role, or remove a group member
CREATE OR REPLACE FUNCTION public.upsert_group_member_rpc(
  p_mutation_id uuid,
  p_group_id uuid,
  p_member_id uuid,
  p_display_name text,
  p_role text DEFAULT 'member',
  p_status text DEFAULT 'active',
  p_expected_revision bigint DEFAULT 0,
  p_deleted boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing_result jsonb;
  v_current public.group_members%ROWTYPE;
  v_actor public.group_members%ROWTYPE;
  v_is_existing boolean := false;
  v_is_admin boolean;
  v_result jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT result_payload INTO v_existing_result
  FROM public.processed_client_mutations
  WHERE mutation_id = p_mutation_id AND user_id = v_user_id;
  IF v_existing_result IS NOT NULL THEN
    RETURN v_existing_result;
  END IF;

  IF NOT public.is_group_member(p_group_id, v_user_id) THEN
    RAISE EXCEPTION 'Must be an active group member' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_actor
  FROM public.group_members
  WHERE group_id = p_group_id AND user_id = v_user_id AND status = 'active' AND deleted_at IS NULL
  LIMIT 1;

  v_is_admin := v_actor.role IN ('owner', 'admin');

  SELECT * INTO v_current FROM public.group_members WHERE id = p_member_id FOR UPDATE;
  v_is_existing := FOUND;

  IF NOT v_is_existing THEN
    IF p_role <> 'member' AND NOT v_is_admin THEN
      RAISE EXCEPTION 'Only owner or admin can assign elevated roles' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.group_members (id, group_id, user_id, display_name, role, status, revision)
    VALUES (
      p_member_id,
      p_group_id,
      NULL,
      btrim(p_display_name),
      CASE WHEN v_is_admin AND p_role IN ('admin', 'member') THEN p_role ELSE 'member' END,
      'active',
      1
    )
    RETURNING * INTO v_current;

    INSERT INTO public.activity_logs (group_id, actor_user_id, actor_member_id, action, entity_type, entity_id, payload)
    VALUES (
      p_group_id,
      v_user_id,
      v_actor.id,
      'member_added',
      'member',
      v_current.id,
      jsonb_build_object('display_name', v_current.display_name)
    );
  ELSE
    IF v_current.group_id <> p_group_id THEN
      RAISE EXCEPTION 'Member does not belong to group' USING ERRCODE = '42501';
    END IF;

    -- Self can rename self; only admin/owner can rename others, change roles, or remove others
    IF v_current.user_id IS DISTINCT FROM v_user_id AND NOT v_is_admin THEN
      IF p_deleted OR p_status = 'removed' OR p_role IS DISTINCT FROM v_current.role THEN
        RAISE EXCEPTION 'Only owner or admin can remove members or change roles' USING ERRCODE = '42501';
      END IF;
    END IF;

    IF v_current.role = 'owner' AND (p_deleted OR p_status = 'removed' OR p_role <> 'owner') THEN
      RAISE EXCEPTION 'Group owner cannot be removed or demoted' USING ERRCODE = '42501';
    END IF;

    IF v_current.revision <> p_expected_revision THEN
      RETURN jsonb_build_object(
        'status', 'conflict',
        'server_revision', v_current.revision,
        'server_record', to_jsonb(v_current)
      );
    END IF;

    UPDATE public.group_members
    SET
      display_name = btrim(p_display_name),
      role = CASE
        WHEN v_current.role = 'owner' THEN 'owner'
        WHEN v_is_admin AND p_role IN ('admin', 'member') THEN p_role
        ELSE v_current.role
      END,
      status = CASE WHEN p_deleted OR p_status = 'removed' THEN 'removed' ELSE 'active' END,
      deleted_at = CASE WHEN p_deleted THEN COALESCE(deleted_at, now()) ELSE NULL END,
      revision = v_current.revision + 1,
      updated_at = now()
    WHERE id = p_member_id
    RETURNING * INTO v_current;

    INSERT INTO public.activity_logs (group_id, actor_user_id, actor_member_id, action, entity_type, entity_id, payload)
    VALUES (
      p_group_id,
      v_user_id,
      v_actor.id,
      CASE WHEN p_deleted OR v_current.status = 'removed' THEN 'member_removed' ELSE 'member_updated' END,
      'member',
      v_current.id,
      jsonb_build_object('display_name', v_current.display_name, 'role', v_current.role, 'status', v_current.status)
    );
  END IF;

  v_result := jsonb_build_object('status', 'applied', 'member', to_jsonb(v_current));

  INSERT INTO public.processed_client_mutations(mutation_id, user_id, group_id, entity_type, entity_id, result_status, result_payload)
  VALUES (p_mutation_id, v_user_id, p_group_id, 'member', p_member_id, 'applied', v_result);

  RETURN v_result;
END;
$$;

-- 7. Atomic expense create / update / soft-delete with payers, splits, revision guard, and audit log
CREATE OR REPLACE FUNCTION public.upsert_expense_rpc(
  p_mutation_id uuid,
  p_expense_id uuid,
  p_group_id uuid,
  p_description text,
  p_amount_minor bigint,
  p_currency text,
  p_paid_by_member_id uuid,
  p_category text,
  p_expense_date date,
  p_notes text,
  p_receipt_ref text,
  p_split_method text,
  p_payers jsonb,
  p_splits jsonb,
  p_expected_revision bigint DEFAULT 0,
  p_deleted boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing_result jsonb;
  v_group public.groups%ROWTYPE;
  v_actor public.group_members%ROWTYPE;
  v_current public.expenses%ROWTYPE;
  v_is_existing boolean := false;
  v_payers_sum bigint := 0;
  v_splits_sum bigint := 0;
  v_invalid_member_count integer := 0;
  v_payers_out jsonb;
  v_splits_out jsonb;
  v_result jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT result_payload INTO v_existing_result
  FROM public.processed_client_mutations
  WHERE mutation_id = p_mutation_id AND user_id = v_user_id;
  IF v_existing_result IS NOT NULL THEN
    RETURN v_existing_result;
  END IF;

  IF NOT public.is_group_member(p_group_id, v_user_id) THEN
    RAISE EXCEPTION 'Not an active member of this group' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_group FROM public.groups WHERE id = p_group_id AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Group not found or deleted' USING ERRCODE = 'P0002';
  END IF;

  IF p_currency <> v_group.currency THEN
    RAISE EXCEPTION 'Expense currency must match group currency (%)' , v_group.currency USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_actor
  FROM public.group_members
  WHERE group_id = p_group_id AND user_id = v_user_id AND status = 'active' AND deleted_at IS NULL
  LIMIT 1;

  SELECT * INTO v_current FROM public.expenses WHERE id = p_expense_id FOR UPDATE;
  v_is_existing := FOUND;

  IF v_is_existing THEN
    IF v_current.group_id <> p_group_id THEN
      RAISE EXCEPTION 'Expense does not belong to group' USING ERRCODE = '42501';
    END IF;

    IF NOT v_group.allow_member_edit_all
       AND v_current.created_by_user_id <> v_user_id
       AND v_actor.role NOT IN ('owner', 'admin') THEN
      RAISE EXCEPTION 'Insufficient permissions to edit this expense' USING ERRCODE = '42501';
    END IF;

    IF v_current.revision <> p_expected_revision THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(ep)), '[]'::jsonb) INTO v_payers_out
      FROM public.expense_payers ep WHERE ep.expense_id = v_current.id;
      SELECT COALESCE(jsonb_agg(to_jsonb(es)), '[]'::jsonb) INTO v_splits_out
      FROM public.expense_splits es WHERE es.expense_id = v_current.id;

      RETURN jsonb_build_object(
        'status', 'conflict',
        'server_revision', v_current.revision,
        'server_record', to_jsonb(v_current),
        'server_payers', v_payers_out,
        'server_splits', v_splits_out
      );
    END IF;
  END IF;

  IF NOT p_deleted THEN
    -- Validate payer & split sums exactly equal p_amount_minor
    SELECT COALESCE(SUM((elem->>'amount_minor')::bigint), 0) INTO v_payers_sum
    FROM jsonb_array_elements(p_payers) AS elem;

    SELECT COALESCE(SUM((elem->>'owed_minor')::bigint), 0) INTO v_splits_sum
    FROM jsonb_array_elements(p_splits) AS elem;

    IF v_payers_sum <> p_amount_minor THEN
      RAISE EXCEPTION 'Payer amounts (%) must equal expense amount (%)', v_payers_sum, p_amount_minor USING ERRCODE = '22023';
    END IF;

    IF v_splits_sum <> p_amount_minor THEN
      RAISE EXCEPTION 'Split shares (%) must equal expense amount (%)', v_splits_sum, p_amount_minor USING ERRCODE = '22023';
    END IF;

    -- Verify all referenced member IDs belong to this group
    SELECT COUNT(*) INTO v_invalid_member_count
    FROM (
      SELECT (elem->>'member_id')::uuid AS mid FROM jsonb_array_elements(p_payers) elem
      UNION ALL
      SELECT (elem->>'member_id')::uuid AS mid FROM jsonb_array_elements(p_splits) elem
      UNION ALL
      SELECT p_paid_by_member_id AS mid
    ) refs
    WHERE NOT EXISTS (
      SELECT 1 FROM public.group_members gm
      WHERE gm.id = refs.mid AND gm.group_id = p_group_id AND gm.deleted_at IS NULL
    );

    IF v_invalid_member_count > 0 THEN
      RAISE EXCEPTION 'One or more referenced members do not belong to group' USING ERRCODE = '23503';
    END IF;
  END IF;

  IF NOT v_is_existing THEN
    IF p_deleted THEN
      RAISE EXCEPTION 'Cannot create an already deleted expense' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.expenses (
      id, group_id, description, amount_minor, currency, paid_by_member_id,
      created_by_user_id, category, expense_date, notes, receipt_ref, split_method,
      revision, deleted_at
    )
    VALUES (
      p_expense_id, p_group_id, btrim(p_description), p_amount_minor, p_currency, p_paid_by_member_id,
      v_user_id, p_category, p_expense_date, COALESCE(p_notes, ''), p_receipt_ref, p_split_method,
      1, CASE WHEN p_deleted THEN now() ELSE NULL END
    )
    RETURNING * INTO v_current;
  ELSE
    UPDATE public.expenses
    SET
      description = btrim(p_description),
      amount_minor = p_amount_minor,
      paid_by_member_id = p_paid_by_member_id,
      category = p_category,
      expense_date = p_expense_date,
      notes = COALESCE(p_notes, ''),
      receipt_ref = p_receipt_ref,
      split_method = p_split_method,
      deleted_at = CASE WHEN p_deleted THEN COALESCE(deleted_at, now()) ELSE NULL END,
      revision = v_current.revision + 1,
      updated_at = now()
    WHERE id = p_expense_id
    RETURNING * INTO v_current;
  END IF;

  IF NOT p_deleted THEN
    DELETE FROM public.expense_payers WHERE expense_id = p_expense_id;
    INSERT INTO public.expense_payers (id, expense_id, group_id, member_id, amount_minor)
    SELECT
      COALESCE((elem->>'id')::uuid, gen_random_uuid()),
      p_expense_id,
      p_group_id,
      (elem->>'member_id')::uuid,
      (elem->>'amount_minor')::bigint
    FROM jsonb_array_elements(p_payers) AS elem;

    DELETE FROM public.expense_splits WHERE expense_id = p_expense_id;
    INSERT INTO public.expense_splits (id, expense_id, group_id, member_id, owed_minor, share_value, included)
    SELECT
      COALESCE((elem->>'id')::uuid, gen_random_uuid()),
      p_expense_id,
      p_group_id,
      (elem->>'member_id')::uuid,
      (elem->>'owed_minor')::bigint,
      COALESCE((elem->>'share_value')::bigint, 0),
      COALESCE((elem->>'included')::boolean, true)
    FROM jsonb_array_elements(p_splits) AS elem;
  END IF;

  INSERT INTO public.activity_logs (group_id, actor_user_id, actor_member_id, action, entity_type, entity_id, payload)
  VALUES (
    p_group_id,
    v_user_id,
    v_actor.id,
    CASE
      WHEN p_deleted THEN 'expense_deleted'
      WHEN v_current.revision = 1 THEN 'expense_created'
      ELSE 'expense_updated'
    END,
    'expense',
    v_current.id,
    jsonb_build_object(
      'description', v_current.description,
      'amount_minor', v_current.amount_minor,
      'currency', v_current.currency,
      'revision', v_current.revision
    )
  );

  SELECT COALESCE(jsonb_agg(to_jsonb(ep)), '[]'::jsonb) INTO v_payers_out
  FROM public.expense_payers ep WHERE ep.expense_id = v_current.id;
  SELECT COALESCE(jsonb_agg(to_jsonb(es)), '[]'::jsonb) INTO v_splits_out
  FROM public.expense_splits es WHERE es.expense_id = v_current.id;

  v_result := jsonb_build_object(
    'status', 'applied',
    'expense', to_jsonb(v_current),
    'payers', v_payers_out,
    'splits', v_splits_out
  );

  INSERT INTO public.processed_client_mutations(mutation_id, user_id, group_id, entity_type, entity_id, result_status, result_payload)
  VALUES (p_mutation_id, v_user_id, p_group_id, 'expense', p_expense_id, 'applied', v_result);

  RETURN v_result;
END;
$$;

-- 8. Atomic settlement create / update / soft-delete
CREATE OR REPLACE FUNCTION public.upsert_settlement_rpc(
  p_mutation_id uuid,
  p_settlement_id uuid,
  p_group_id uuid,
  p_from_member_id uuid,
  p_to_member_id uuid,
  p_amount_minor bigint,
  p_currency text,
  p_settled_at timestamptz,
  p_notes text DEFAULT '',
  p_expected_revision bigint DEFAULT 0,
  p_deleted boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing_result jsonb;
  v_group public.groups%ROWTYPE;
  v_actor public.group_members%ROWTYPE;
  v_current public.settlements%ROWTYPE;
  v_is_existing boolean := false;
  v_result jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT result_payload INTO v_existing_result
  FROM public.processed_client_mutations
  WHERE mutation_id = p_mutation_id AND user_id = v_user_id;
  IF v_existing_result IS NOT NULL THEN
    RETURN v_existing_result;
  END IF;

  IF NOT public.is_group_member(p_group_id, v_user_id) THEN
    RAISE EXCEPTION 'Not an active member of this group' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_group FROM public.groups WHERE id = p_group_id AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Group not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_currency <> v_group.currency THEN
    RAISE EXCEPTION 'Settlement currency must match group currency' USING ERRCODE = '22023';
  END IF;

  IF p_from_member_id = p_to_member_id THEN
    RAISE EXCEPTION 'Payer and payee cannot be the same member' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.group_members WHERE id = p_from_member_id AND group_id = p_group_id AND deleted_at IS NULL
  ) OR NOT EXISTS (
    SELECT 1 FROM public.group_members WHERE id = p_to_member_id AND group_id = p_group_id AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Settlement members must belong to group' USING ERRCODE = '23503';
  END IF;

  SELECT * INTO v_actor
  FROM public.group_members
  WHERE group_id = p_group_id AND user_id = v_user_id AND status = 'active' AND deleted_at IS NULL
  LIMIT 1;

  SELECT * INTO v_current FROM public.settlements WHERE id = p_settlement_id FOR UPDATE;
  v_is_existing := FOUND;

  IF v_is_existing THEN
    IF v_current.group_id <> p_group_id THEN
      RAISE EXCEPTION 'Settlement does not belong to group' USING ERRCODE = '42501';
    END IF;

    IF NOT v_group.allow_member_edit_all
       AND v_current.created_by_user_id <> v_user_id
       AND v_actor.role NOT IN ('owner', 'admin') THEN
      RAISE EXCEPTION 'Insufficient permissions to modify this settlement' USING ERRCODE = '42501';
    END IF;

    IF v_current.revision <> p_expected_revision THEN
      RETURN jsonb_build_object(
        'status', 'conflict',
        'server_revision', v_current.revision,
        'server_record', to_jsonb(v_current)
      );
    END IF;

    UPDATE public.settlements
    SET
      from_member_id = p_from_member_id,
      to_member_id = p_to_member_id,
      amount_minor = p_amount_minor,
      settled_at = COALESCE(p_settled_at, settled_at),
      notes = COALESCE(p_notes, ''),
      deleted_at = CASE WHEN p_deleted THEN COALESCE(deleted_at, now()) ELSE NULL END,
      revision = v_current.revision + 1,
      updated_at = now()
    WHERE id = p_settlement_id
    RETURNING * INTO v_current;
  ELSE
    INSERT INTO public.settlements (
      id, group_id, from_member_id, to_member_id, amount_minor, currency,
      settled_at, notes, created_by_user_id, revision, deleted_at
    )
    VALUES (
      p_settlement_id, p_group_id, p_from_member_id, p_to_member_id, p_amount_minor, p_currency,
      COALESCE(p_settled_at, now()), COALESCE(p_notes, ''), v_user_id, 1,
      CASE WHEN p_deleted THEN now() ELSE NULL END
    )
    RETURNING * INTO v_current;
  END IF;

  INSERT INTO public.activity_logs (group_id, actor_user_id, actor_member_id, action, entity_type, entity_id, payload)
  VALUES (
    p_group_id,
    v_user_id,
    v_actor.id,
    CASE WHEN p_deleted THEN 'settlement_deleted' ELSE 'settlement_recorded' END,
    'settlement',
    v_current.id,
    jsonb_build_object(
      'from_member_id', v_current.from_member_id,
      'to_member_id', v_current.to_member_id,
      'amount_minor', v_current.amount_minor,
      'currency', v_current.currency
    )
  );

  v_result := jsonb_build_object('status', 'applied', 'settlement', to_jsonb(v_current));

  INSERT INTO public.processed_client_mutations(mutation_id, user_id, group_id, entity_type, entity_id, result_status, result_payload)
  VALUES (p_mutation_id, v_user_id, p_group_id, 'settlement', p_settlement_id, 'applied', v_result);

  RETURN v_result;
END;
$$;

-- 9. Pull authoritative snapshot / incremental delta for a group
CREATE OR REPLACE FUNCTION public.pull_group_delta_rpc(
  p_group_id uuid,
  p_since timestamptz DEFAULT to_timestamp(0)
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_since timestamptz := COALESCE(p_since, to_timestamp(0));
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_group_member(p_group_id, v_user_id) THEN
    RAISE EXCEPTION 'Not authorized to access this group' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'server_time', now(),
    'group', (SELECT to_jsonb(g) FROM public.groups g WHERE g.id = p_group_id),
    'members', COALESCE((
      SELECT jsonb_agg(to_jsonb(m))
      FROM public.group_members m
      WHERE m.group_id = p_group_id AND m.updated_at >= v_since
    ), '[]'::jsonb),
    'expenses', COALESCE((
      SELECT jsonb_agg(to_jsonb(e))
      FROM public.expenses e
      WHERE e.group_id = p_group_id AND e.updated_at >= v_since
    ), '[]'::jsonb),
    'expense_payers', COALESCE((
      SELECT jsonb_agg(to_jsonb(ep))
      FROM public.expense_payers ep
      JOIN public.expenses e ON e.id = ep.expense_id
      WHERE ep.group_id = p_group_id AND e.updated_at >= v_since
    ), '[]'::jsonb),
    'expense_splits', COALESCE((
      SELECT jsonb_agg(to_jsonb(es))
      FROM public.expense_splits es
      JOIN public.expenses e ON e.id = es.expense_id
      WHERE es.group_id = p_group_id AND e.updated_at >= v_since
    ), '[]'::jsonb),
    'settlements', COALESCE((
      SELECT jsonb_agg(to_jsonb(s))
      FROM public.settlements s
      WHERE s.group_id = p_group_id AND s.updated_at >= v_since
    ), '[]'::jsonb),
    'activity_logs', COALESCE((
      SELECT jsonb_agg(to_jsonb(a) ORDER BY a.created_at DESC)
      FROM public.activity_logs a
      WHERE a.group_id = p_group_id AND a.created_at >= v_since
    ), '[]'::jsonb),
    'invites', CASE
      WHEN public.is_group_admin(p_group_id, v_user_id) THEN COALESCE((
        SELECT jsonb_agg(to_jsonb(gi))
        FROM public.group_invites gi
        WHERE gi.group_id = p_group_id
      ), '[]'::jsonb)
      ELSE '[]'::jsonb
    END
  );
END;
$$;

-- 10. List all groups the authenticated user belongs to
CREATE OR REPLACE FUNCTION public.list_my_groups_rpc()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT COALESCE(jsonb_agg(to_jsonb(g)), '[]'::jsonb)
  FROM public.groups g
  WHERE public.is_group_member(g.id, auth.uid())
    AND g.deleted_at IS NULL;
$$;

-- Restrict RPC execute permissions strictly to authenticated role
REVOKE ALL ON FUNCTION public.create_group_with_owner_rpc(uuid, uuid, text, text, text, uuid, text, boolean, uuid, text, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_group_with_owner_rpc(uuid, uuid, text, text, text, uuid, text, boolean, uuid, text, text, timestamptz) TO authenticated;

REVOKE ALL ON FUNCTION public.update_group_rpc(uuid, uuid, text, text, text, boolean, bigint, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_group_rpc(uuid, uuid, text, text, text, boolean, bigint, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.rotate_group_invite_rpc(uuid, uuid, uuid, text, text, timestamptz, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rotate_group_invite_rpc(uuid, uuid, uuid, text, text, timestamptz, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.revoke_group_invites_rpc(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revoke_group_invites_rpc(uuid, uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.join_group_by_invite_rpc(text, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_group_by_invite_rpc(text, text, uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.upsert_group_member_rpc(uuid, uuid, uuid, text, text, text, bigint, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_group_member_rpc(uuid, uuid, uuid, text, text, text, bigint, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.upsert_expense_rpc(uuid, uuid, uuid, text, bigint, text, uuid, text, date, text, text, text, jsonb, jsonb, bigint, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_expense_rpc(uuid, uuid, uuid, text, bigint, text, uuid, text, date, text, text, text, jsonb, jsonb, bigint, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.upsert_settlement_rpc(uuid, uuid, uuid, uuid, uuid, bigint, text, timestamptz, text, bigint, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_settlement_rpc(uuid, uuid, uuid, uuid, uuid, bigint, text, timestamptz, text, bigint, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.pull_group_delta_rpc(uuid, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pull_group_delta_rpc(uuid, timestamptz) TO authenticated;

REVOKE ALL ON FUNCTION public.list_my_groups_rpc() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_my_groups_rpc() TO authenticated;

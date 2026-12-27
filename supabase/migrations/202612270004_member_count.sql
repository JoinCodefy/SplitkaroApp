-- Add family/unit member_count column to group_members (defaults to 1 for individual friends)
ALTER TABLE public.group_members
  ADD COLUMN IF NOT EXISTS member_count integer NOT NULL DEFAULT 1 CHECK (member_count BETWEEN 1 AND 50);

DROP FUNCTION IF EXISTS public.create_group_with_owner_rpc(uuid, uuid, text, text, text, uuid, text, boolean, uuid, text, text, timestamptz);
DROP FUNCTION IF EXISTS public.upsert_group_member_rpc(uuid, uuid, uuid, text, text, text, bigint, boolean);

-- Update create_group_with_owner_rpc to optionally accept p_owner_member_count (backwards compatible)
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
  p_invite_expires_at timestamptz DEFAULT NULL,
  p_owner_member_count integer DEFAULT 1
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

  INSERT INTO public.group_members (id, group_id, user_id, display_name, member_count, role, status, revision)
  VALUES (
    p_owner_member_id,
    p_group_id,
    v_user_id,
    btrim(p_owner_display_name),
    GREATEST(1, LEAST(50, COALESCE(p_owner_member_count, 1))),
    'owner',
    'active',
    1
  )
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

-- Update upsert_group_member_rpc to accept p_member_count
CREATE OR REPLACE FUNCTION public.upsert_group_member_rpc(
  p_mutation_id uuid,
  p_group_id uuid,
  p_member_id uuid,
  p_display_name text,
  p_role text DEFAULT 'member',
  p_status text DEFAULT 'active',
  p_expected_revision bigint DEFAULT 0,
  p_deleted boolean DEFAULT false,
  p_member_count integer DEFAULT 1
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
  v_count integer := GREATEST(1, LEAST(50, COALESCE(p_member_count, 1)));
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

    INSERT INTO public.group_members (id, group_id, user_id, display_name, member_count, role, status, revision)
    VALUES (
      p_member_id,
      p_group_id,
      NULL,
      btrim(p_display_name),
      v_count,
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
      jsonb_build_object('display_name', v_current.display_name, 'member_count', v_current.member_count)
    );
  ELSE
    IF v_current.group_id <> p_group_id THEN
      RAISE EXCEPTION 'Member does not belong to group' USING ERRCODE = '42501';
    END IF;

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
      member_count = v_count,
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
      jsonb_build_object('display_name', v_current.display_name, 'member_count', v_current.member_count, 'role', v_current.role, 'status', v_current.status)
    );
  END IF;

  v_result := jsonb_build_object('status', 'applied', 'member', to_jsonb(v_current));

  INSERT INTO public.processed_client_mutations(mutation_id, user_id, group_id, entity_type, entity_id, result_status, result_payload)
  VALUES (p_mutation_id, v_user_id, p_group_id, 'member', p_member_id, 'applied', v_result);

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.create_group_with_owner_rpc(uuid, uuid, text, text, text, uuid, text, boolean, uuid, text, text, timestamptz, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_group_with_owner_rpc(uuid, uuid, text, text, text, uuid, text, boolean, uuid, text, text, timestamptz, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.upsert_group_member_rpc(uuid, uuid, uuid, text, text, text, bigint, boolean, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_group_member_rpc(uuid, uuid, uuid, text, text, text, bigint, boolean, integer) TO authenticated;

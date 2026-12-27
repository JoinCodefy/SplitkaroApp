-- Allow invitees joining via QR/link to preview group + claim an existing unclaimed
-- local member slot (created earlier by the group owner) instead of creating duplicates.

CREATE OR REPLACE FUNCTION public.preview_group_by_invite_rpc(
  p_raw_token text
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
  v_existing_member public.group_members%ROWTYPE;
  v_claimable jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_raw_token IS NULL OR char_length(btrim(p_raw_token)) < 12 THEN
    RAISE EXCEPTION 'Invalid invitation token format' USING ERRCODE = '22023';
  END IF;

  -- Share per-user rate limit bucket to prevent token brute-forcing
  INSERT INTO public.invite_rate_limits (user_id, window_bucket, attempt_count)
  VALUES (v_user_id, v_bucket, 1)
  ON CONFLICT (user_id, window_bucket)
  DO UPDATE SET attempt_count = public.invite_rate_limits.attempt_count + 1
  RETURNING attempt_count INTO v_attempts;

  IF v_attempts > 25 THEN
    RAISE EXCEPTION 'Too many invite attempts. Please wait a few minutes.' USING ERRCODE = 'P0001';
  END IF;

  v_token_hash := encode(extensions.digest(btrim(p_raw_token), 'sha256'), 'hex');

  SELECT * INTO v_invite
  FROM public.group_invites
  WHERE token_hash = v_token_hash;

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

  SELECT * INTO v_existing_member
  FROM public.group_members
  WHERE group_id = v_group.id AND user_id = v_user_id AND status = 'active' AND deleted_at IS NULL
  LIMIT 1;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', gm.id,
        'display_name', gm.display_name,
        'member_count', gm.member_count
      )
      ORDER BY gm.created_at ASC
    ),
    '[]'::jsonb
  ) INTO v_claimable
  FROM public.group_members gm
  WHERE gm.group_id = v_group.id
    AND gm.user_id IS NULL
    AND gm.status = 'active'
    AND gm.deleted_at IS NULL;

  RETURN jsonb_build_object(
    'group', jsonb_build_object(
      'id', v_group.id,
      'name', v_group.name,
      'type', v_group.type,
      'currency', v_group.currency
    ),
    'already_member', CASE WHEN v_existing_member.id IS NOT NULL THEN to_jsonb(v_existing_member) ELSE NULL END,
    'claimable_members', v_claimable
  );
END;
$$;

DROP FUNCTION IF EXISTS public.join_group_by_invite_rpc(text, text, uuid);

CREATE OR REPLACE FUNCTION public.join_group_by_invite_rpc(
  p_raw_token text,
  p_display_name text DEFAULT NULL,
  p_member_id uuid DEFAULT NULL,
  p_claim_member_id uuid DEFAULT NULL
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
  v_claimed boolean := false;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_raw_token IS NULL OR char_length(btrim(p_raw_token)) < 12 THEN
    RAISE EXCEPTION 'Invalid invitation token format' USING ERRCODE = '22023';
  END IF;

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
    IF p_claim_member_id IS NOT NULL THEN
      SELECT * INTO v_member
      FROM public.group_members
      WHERE id = p_claim_member_id
        AND group_id = v_group.id
        AND user_id IS NULL
        AND status = 'active'
        AND deleted_at IS NULL
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Selected member spot is no longer available or already claimed' USING ERRCODE = 'P0002';
      END IF;

      UPDATE public.group_members
      SET
        user_id = v_user_id,
        display_name = COALESCE(NULLIF(btrim(COALESCE(p_display_name, '')), ''), display_name),
        revision = revision + 1,
        updated_at = now()
      WHERE id = v_member.id
      RETURNING * INTO v_member;

      v_claimed := true;
    ELSE
      INSERT INTO public.group_members (id, group_id, user_id, display_name, member_count, role, status, revision)
      VALUES (
        COALESCE(p_member_id, gen_random_uuid()),
        v_group.id,
        v_user_id,
        COALESCE(NULLIF(btrim(COALESCE(p_display_name, '')), ''), 'Guest'),
        1,
        'member',
        'active',
        1
      )
      RETURNING * INTO v_member;
    END IF;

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
      jsonb_build_object('display_name', v_member.display_name, 'claimed', v_claimed)
    );
  END IF;

  RETURN jsonb_build_object(
    'status', 'joined',
    'group', to_jsonb(v_group),
    'member', to_jsonb(v_member)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.preview_group_by_invite_rpc(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.preview_group_by_invite_rpc(text) TO authenticated;

REVOKE ALL ON FUNCTION public.join_group_by_invite_rpc(text, text, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_group_by_invite_rpc(text, text, uuid, uuid) TO authenticated;

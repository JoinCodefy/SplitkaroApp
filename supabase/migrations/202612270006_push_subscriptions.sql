-- Store per-device Web Push & Expo Push (Android / iOS) subscriptions securely per user

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_id text NOT NULL CHECK (char_length(btrim(device_id)) BETWEEN 1 AND 128),
  platform text NOT NULL CHECK (platform IN ('web', 'android', 'ios')),
  expo_push_token text,
  web_push_subscription jsonb,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, device_id)
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user
  ON public.push_subscriptions (user_id)
  WHERE enabled = true;

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY push_subscriptions_select_own ON public.push_subscriptions
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY push_subscriptions_insert_own ON public.push_subscriptions
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY push_subscriptions_update_own ON public.push_subscriptions
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY push_subscriptions_delete_own ON public.push_subscriptions
  FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE OR REPLACE FUNCTION public.upsert_push_subscription_rpc(
  p_device_id text,
  p_platform text,
  p_expo_push_token text DEFAULT NULL,
  p_web_push_subscription jsonb DEFAULT NULL,
  p_enabled boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_row public.push_subscriptions%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_platform NOT IN ('web', 'android', 'ios') THEN
    RAISE EXCEPTION 'Invalid platform' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.push_subscriptions (
    user_id,
    device_id,
    platform,
    expo_push_token,
    web_push_subscription,
    enabled,
    updated_at
  )
  VALUES (
    v_user_id,
    btrim(p_device_id),
    p_platform,
    NULLIF(btrim(COALESCE(p_expo_push_token, '')), ''),
    p_web_push_subscription,
    COALESCE(p_enabled, true),
    now()
  )
  ON CONFLICT (user_id, device_id)
  DO UPDATE SET
    platform = excluded.platform,
    expo_push_token = COALESCE(excluded.expo_push_token, public.push_subscriptions.expo_push_token),
    web_push_subscription = COALESCE(excluded.web_push_subscription, public.push_subscriptions.web_push_subscription),
    enabled = excluded.enabled,
    updated_at = now()
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

CREATE OR REPLACE FUNCTION public.disable_push_subscription_rpc(
  p_device_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.push_subscriptions
  SET enabled = false, updated_at = now()
  WHERE user_id = v_user_id AND device_id = btrim(p_device_id);
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_push_subscription_rpc(text, text, text, jsonb, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_push_subscription_rpc(text, text, text, jsonb, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.disable_push_subscription_rpc(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.disable_push_subscription_rpc(text) TO authenticated;

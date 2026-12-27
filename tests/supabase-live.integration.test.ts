import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { generateInviteTokenPair, generateUuid } from '@/utils/crypto';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
const supabaseAnonKey =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  '';
const hasLiveSupabase =
  supabaseUrl.startsWith('https://') &&
  supabaseAnonKey.length > 20 &&
  !supabaseUrl.includes('your-project-ref');

describe.skipIf(!hasLiveSupabase)('Live Supabase Anonymous Auth, RPC & RLS Integration', () => {
  it('enforces guest auth, invite joining, and cross-group RLS isolation on live Supabase', async () => {
    const clientA = createClient(supabaseUrl, supabaseAnonKey);
    const clientB = createClient(supabaseUrl, supabaseAnonKey);
    const clientC = createClient(supabaseUrl, supabaseAnonKey);

    const authA = await clientA.auth.signInAnonymously();
    const authB = await clientB.auth.signInAnonymously();
    const authC = await clientC.auth.signInAnonymously();
    expect(authA.error).toBeNull();
    expect(authB.error).toBeNull();
    expect(authC.error).toBeNull();

    const groupId = generateUuid();
    const memberAId = generateUuid();
    const inviteId = generateUuid();
    const pair = await generateInviteTokenPair();

    const createRes = await clientA.rpc('create_group_with_owner_rpc', {
      p_mutation_id: generateUuid(),
      p_group_id: groupId,
      p_name: 'Live Integration Group',
      p_type: 'trip',
      p_currency: 'INR',
      p_owner_member_id: memberAId,
      p_owner_display_name: 'Tester A',
      p_allow_member_edit_all: true,
      p_invite_id: inviteId,
      p_invite_token_hash: pair.tokenHash,
      p_invite_code_hint: pair.codeHint,
      p_invite_expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    });
    expect(createRes.error).toBeNull();

    // Non-member C must see 0 rows via direct table select (RLS) and fail RPC pull
    const directSelectC = await clientC.from('groups').select('*').eq('id', groupId);
    expect(directSelectC.data ?? []).toHaveLength(0);
    const pullC = await clientC.rpc('pull_group_delta_rpc', { p_group_id: groupId });
    expect(pullC.error).not.toBeNull();

    // Non-member C cannot insert directly into group_members
    const badInsertC = await clientC.from('group_members').insert({
      id: generateUuid(),
      group_id: groupId,
      user_id: authC.data.user?.id,
      display_name: 'Intruder',
      role: 'owner',
      status: 'active',
    });
    expect(badInsertC.error).not.toBeNull();

    // Member B joins safely using invite token RPC
    const joinB = await clientB.rpc('join_group_by_invite_rpc', {
      p_raw_token: pair.rawToken,
      p_display_name: 'Tester B',
      p_member_id: generateUuid(),
    });
    expect(joinB.error).toBeNull();
  });
});

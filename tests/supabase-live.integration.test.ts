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
    const memberBId = generateUuid();
    const joinB = await clientB.rpc('join_group_by_invite_rpc', {
      p_raw_token: pair.rawToken,
      p_display_name: 'Tester B',
      p_member_id: memberBId,
    });
    expect(joinB.error).toBeNull();

    // User B lists their groups and immediately sees the joined group
    const myGroupsB = await clientB.rpc('list_my_groups_rpc');
    expect(myGroupsB.error).toBeNull();
    const groupListB = Array.isArray(myGroupsB.data) ? myGroupsB.data : [];
    expect(groupListB.some((g: { id: string }) => g.id === groupId)).toBe(true);

    // User A creates an expense; User B pulls delta and sees expense + activity log
    const expenseId = generateUuid();
    const addExp = await clientA.rpc('upsert_expense_rpc', {
      p_mutation_id: generateUuid(),
      p_expense_id: expenseId,
      p_group_id: groupId,
      p_description: 'Tea & Snacks',
      p_amount_minor: 20000,
      p_currency: 'INR',
      p_paid_by_member_id: memberAId,
      p_category: 'food',
      p_expense_date: new Date().toISOString().slice(0, 10),
      p_notes: '',
      p_receipt_ref: null,
      p_split_method: 'equal',
      p_payers: [{ id: generateUuid(), member_id: memberAId, amount_minor: 20000 }],
      p_splits: [
        { id: generateUuid(), member_id: memberAId, owed_minor: 10000, share_value: 0, included: true },
        { id: generateUuid(), member_id: memberBId, owed_minor: 10000, share_value: 0, included: true },
      ],
      p_expected_revision: 0,
      p_deleted: false,
    });
    expect(addExp.error).toBeNull();

    const pullB = await clientB.rpc('pull_group_delta_rpc', {
      p_group_id: groupId,
      p_since: '1970-01-01T00:00:00.000Z',
    });
    expect(pullB.error).toBeNull();
    const pullPayload = pullB.data as {
      expenses?: { id: string }[];
      activity_logs?: { action: string }[];
    };
    expect(pullPayload.expenses?.some((e) => e.id === expenseId)).toBe(true);
    expect(pullPayload.activity_logs?.some((a) => a.action === 'expense_created')).toBe(true);

    // User A deletes the group; User B stops seeing it in list_my_groups_rpc and sees deleted_at in pull_group_delta_rpc
    const delGroup = await clientA.rpc('update_group_rpc', {
      p_mutation_id: generateUuid(),
      p_group_id: groupId,
      p_name: 'Live Integration Group',
      p_type: 'trip',
      p_currency: 'INR',
      p_allow_member_edit_all: true,
      p_expected_revision: 1,
      p_deleted: true,
    });
    expect(delGroup.error).toBeNull();

    const myGroupsAfterDelete = await clientB.rpc('list_my_groups_rpc');
    expect(myGroupsAfterDelete.error).toBeNull();
    const listAfter = Array.isArray(myGroupsAfterDelete.data) ? myGroupsAfterDelete.data : [];
    expect(listAfter.some((g: { id: string }) => g.id === groupId)).toBe(false);

    const pullAfterDelete = await clientB.rpc('pull_group_delta_rpc', {
      p_group_id: groupId,
      p_since: '1970-01-01T00:00:00.000Z',
    });
    expect(pullAfterDelete.error).toBeNull();
    const deletedPayload = pullAfterDelete.data as { group?: { deleted_at?: string | null } };
    expect(deletedPayload.group?.deleted_at).toBeTruthy();
  });
});

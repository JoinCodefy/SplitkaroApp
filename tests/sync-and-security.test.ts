import { describe, expect, it } from 'vitest';
import { DexieRepository } from '@/db/dexie/DexieRepository';
import type { RemoteGroupDelta } from '@/db/repository';
import { calculateGroupBalances } from '@/domain/settlement';
import type {
  ActivityLogRecord,
  ExpenseBundle,
  GroupInviteRecord,
  GroupMemberRecord,
  GroupRecord,
  SettlementRecord,
} from '@/domain/types';
import {
  type CreateGroupRemoteInput,
  type JoinGroupRemoteResult,
  type RemoteSyncGateway,
  type RpcMutationResult,
} from '@/sync/remoteGateway';
import { SyncEngine } from '@/sync/SyncEngine';
import { generateInviteTokenPair, generateUuid, sha256Hex } from '@/utils/crypto';

/**
 * Authoritative in-memory server mirroring PostgreSQL RLS, RPC validation,
 * rate limits, mutation idempotency, and optimistic revision conflict checks.
 */
class SimulatedAuthoritativeBackend {
  groups = new Map<string, GroupRecord>();
  members = new Map<string, GroupMemberRecord>();
  invites = new Map<string, GroupInviteRecord>();
  expenses = new Map<string, ExpenseBundle>();
  settlements = new Map<string, SettlementRecord>();
  activityLogs: ActivityLogRecord[] = [];
  processedMutations = new Map<string, RpcMutationResult>();
  joinAttemptsByUser = new Map<string, number>();

  private realtimeSubscribers = new Map<string, (groupId: string) => void>();

  private isMember(groupId: string, userId: string): boolean {
    return Array.from(this.members.values()).some(
      (m) =>
        m.groupId === groupId &&
        m.userId === userId &&
        m.status === 'active' &&
        m.deletedAt === null,
    );
  }

  private isAdmin(groupId: string, userId: string): boolean {
    return Array.from(this.members.values()).some(
      (m) =>
        m.groupId === groupId &&
        m.userId === userId &&
        (m.role === 'owner' || m.role === 'admin') &&
        m.status === 'active' &&
        m.deletedAt === null,
    );
  }

  private getActorMember(groupId: string, userId: string): GroupMemberRecord | undefined {
    return Array.from(this.members.values()).find(
      (m) =>
        m.groupId === groupId &&
        m.userId === userId &&
        m.status === 'active' &&
        m.deletedAt === null,
    );
  }

  private notifyGroupChanged(groupId: string) {
    for (const cb of this.realtimeSubscribers.values()) {
      cb(groupId);
    }
  }

  asUser(userId: string): RemoteSyncGateway {
    const server = this;

    return {
      async isReady() {
        return Boolean(userId);
      },

      async createGroupWithOwner(input: CreateGroupRemoteInput): Promise<RpcMutationResult> {
        const mutKey = `${userId}:${input.mutationId}`;
        const cached = server.processedMutations.get(mutKey);
        if (cached) return cached;

        const now = new Date().toISOString();
        const group: GroupRecord = {
          ...input.group,
          ownerUserId: userId,
          revision: 1,
          updatedAt: now,
        };
        const member: GroupMemberRecord = {
          ...input.ownerMember,
          userId,
          role: 'owner',
          status: 'active',
          revision: 1,
          updatedAt: now,
        };
        const invite: GroupInviteRecord = {
          id: input.invite.id,
          groupId: group.id,
          tokenHash: input.invite.tokenHash,
          rawTokenLocal: null,
          codeHint: input.invite.codeHint,
          createdByUserId: userId,
          expiresAt: input.invite.expiresAt,
          revokedAt: null,
          maxUses: 100,
          useCount: 0,
          createdAt: now,
        };

        server.groups.set(group.id, group);
        server.members.set(member.id, member);
        server.invites.set(invite.id, invite);
        server.activityLogs.push({
          id: generateUuid(),
          groupId: group.id,
          actorUserId: userId,
          actorMemberId: member.id,
          action: 'group_created',
          entityType: 'group',
          entityId: group.id,
          payload: { name: group.name },
          createdAt: now,
        });

        const res: RpcMutationResult = { status: 'applied', group, member, invite };
        server.processedMutations.set(mutKey, res);
        server.notifyGroupChanged(group.id);
        return res;
      },

      async updateGroup(mutationId, group, expectedRevision, deleted): Promise<RpcMutationResult> {
        const mutKey = `${userId}:${mutationId}`;
        const cached = server.processedMutations.get(mutKey);
        if (cached) return cached;
        if (!server.isAdmin(group.id, userId)) {
          throw new Error('42501: Only group owner or admin can modify group settings');
        }
        const current = server.groups.get(group.id);
        if (!current) throw new Error('Group not found');
        if (current.revision !== expectedRevision) {
          return { status: 'conflict', serverRevision: current.revision, serverGroup: current };
        }
        const updated: GroupRecord = {
          ...group,
          revision: current.revision + 1,
          deletedAt: deleted ? new Date().toISOString() : null,
          updatedAt: new Date().toISOString(),
        };
        server.groups.set(group.id, updated);
        const res: RpcMutationResult = { status: 'applied', group: updated };
        server.processedMutations.set(mutKey, res);
        server.notifyGroupChanged(group.id);
        return res;
      },

      async rotateGroupInvite(mutationId, invite, revokePrevious): Promise<RpcMutationResult> {
        const mutKey = `${userId}:${mutationId}`;
        const cached = server.processedMutations.get(mutKey);
        if (cached) return cached;
        if (!server.isAdmin(invite.groupId, userId)) {
          throw new Error('42501: Only group owner or admin can manage invites');
        }
        const now = new Date().toISOString();
        if (revokePrevious) {
          for (const [id, existing] of server.invites.entries()) {
            if (existing.groupId === invite.groupId && existing.revokedAt === null) {
              server.invites.set(id, { ...existing, revokedAt: now });
            }
          }
        }
        const stored: GroupInviteRecord = { ...invite, rawTokenLocal: null, createdByUserId: userId };
        server.invites.set(stored.id, stored);
        const res: RpcMutationResult = { status: 'applied', invite: stored };
        server.processedMutations.set(mutKey, res);
        return res;
      },

      async revokeGroupInvites(mutationId, groupId): Promise<RpcMutationResult> {
        const mutKey = `${userId}:${mutationId}`;
        const cached = server.processedMutations.get(mutKey);
        if (cached) return cached;
        if (!server.isAdmin(groupId, userId)) {
          throw new Error('42501: Only group owner or admin can revoke invites');
        }
        const now = new Date().toISOString();
        for (const [id, existing] of server.invites.entries()) {
          if (existing.groupId === groupId && existing.revokedAt === null) {
            server.invites.set(id, { ...existing, revokedAt: now });
          }
        }
        const res: RpcMutationResult = { status: 'applied' };
        server.processedMutations.set(mutKey, res);
        return res;
      },

      async upsertMember(mutationId, member, expectedRevision, deleted): Promise<RpcMutationResult> {
        const mutKey = `${userId}:${mutationId}`;
        const cached = server.processedMutations.get(mutKey);
        if (cached) return cached;
        if (!server.isMember(member.groupId, userId)) {
          throw new Error('42501: Must be active group member');
        }
        const current = server.members.get(member.id);
        const now = new Date().toISOString();
        if (!current) {
          const created: GroupMemberRecord = { ...member, revision: 1, updatedAt: now };
          server.members.set(created.id, created);
          const res: RpcMutationResult = { status: 'applied', member: created };
          server.processedMutations.set(mutKey, res);
          server.notifyGroupChanged(created.groupId);
          return res;
        }
        if (current.revision !== expectedRevision) {
          return { status: 'conflict', serverRevision: current.revision, serverMember: current };
        }
        const updated: GroupMemberRecord = {
          ...member,
          revision: current.revision + 1,
          status: deleted ? 'removed' : member.status,
          deletedAt: deleted ? now : null,
          updatedAt: now,
        };
        server.members.set(updated.id, updated);
        const res: RpcMutationResult = { status: 'applied', member: updated };
        server.processedMutations.set(mutKey, res);
        server.notifyGroupChanged(updated.groupId);
        return res;
      },

      async upsertExpense(mutationId, bundle, expectedRevision, deleted): Promise<RpcMutationResult> {
        const mutKey = `${userId}:${mutationId}`;
        const cached = server.processedMutations.get(mutKey);
        if (cached) return cached;

        const group = server.groups.get(bundle.expense.groupId);
        if (!group || !server.isMember(group.id, userId)) {
          throw new Error('42501: Not an active member of this group');
        }

        const actor = server.getActorMember(group.id, userId);
        const current = server.expenses.get(bundle.expense.id);
        const now = new Date().toISOString();

        if (current) {
          if (
            !group.allowMemberEditAll &&
            current.expense.createdByUserId !== userId &&
            actor?.role !== 'owner' &&
            actor?.role !== 'admin'
          ) {
            throw new Error('42501: Insufficient permissions to edit this expense');
          }
          if (current.expense.revision !== expectedRevision) {
            return {
              status: 'conflict',
              serverRevision: current.expense.revision,
              serverExpense: current,
            };
          }
        }

        if (!deleted) {
          const payerSum = bundle.payers.reduce((acc, p) => acc + p.amountMinor, 0);
          const splitSum = bundle.splits.reduce((acc, s) => acc + s.owedMinor, 0);
          if (payerSum !== bundle.expense.amountMinor || splitSum !== bundle.expense.amountMinor) {
            throw new Error('22023: Split/payer totals mismatch');
          }
        }

        const savedBundle: ExpenseBundle = {
          expense: {
            ...bundle.expense,
            createdByUserId: current ? current.expense.createdByUserId : userId,
            revision: current ? current.expense.revision + 1 : 1,
            deletedAt: deleted ? now : null,
            updatedAt: now,
          },
          payers: bundle.payers,
          splits: bundle.splits,
        };
        server.expenses.set(savedBundle.expense.id, savedBundle);

        server.activityLogs.push({
          id: generateUuid(),
          groupId: group.id,
          actorUserId: userId,
          actorMemberId: actor?.id ?? null,
          action: deleted
            ? 'expense_deleted'
            : current
              ? 'expense_updated'
              : 'expense_created',
          entityType: 'expense',
          entityId: savedBundle.expense.id,
          payload: {
            description: savedBundle.expense.description,
            amount_minor: savedBundle.expense.amountMinor,
          },
          createdAt: now,
        });

        const res: RpcMutationResult = { status: 'applied', expense: savedBundle };
        server.processedMutations.set(mutKey, res);
        server.notifyGroupChanged(group.id);
        return res;
      },

      async upsertSettlement(
        mutationId,
        settlement,
        expectedRevision,
        deleted,
      ): Promise<RpcMutationResult> {
        const mutKey = `${userId}:${mutationId}`;
        const cached = server.processedMutations.get(mutKey);
        if (cached) return cached;
        if (!server.isMember(settlement.groupId, userId)) {
          throw new Error('42501: Not an active member of this group');
        }
        const current = server.settlements.get(settlement.id);
        const now = new Date().toISOString();
        if (current && current.revision !== expectedRevision) {
          return {
            status: 'conflict',
            serverRevision: current.revision,
            serverSettlement: current,
          };
        }
        const saved: SettlementRecord = {
          ...settlement,
          createdByUserId: current ? current.createdByUserId : userId,
          revision: current ? current.revision + 1 : 1,
          deletedAt: deleted ? now : null,
          updatedAt: now,
        };
        server.settlements.set(saved.id, saved);
        const res: RpcMutationResult = { status: 'applied', settlement: saved };
        server.processedMutations.set(mutKey, res);
        server.notifyGroupChanged(saved.groupId);
        return res;
      },

      async joinGroupByInvite(
        rawToken: string,
        displayName: string,
        memberId: string,
      ): Promise<JoinGroupRemoteResult> {
        const attempts = (server.joinAttemptsByUser.get(userId) ?? 0) + 1;
        server.joinAttemptsByUser.set(userId, attempts);
        if (attempts > 15) {
          throw new Error('Too many invite attempts. Please wait a few minutes.');
        }

        const hash = await sha256Hex(rawToken.trim());
        const inv = Array.from(server.invites.values()).find((i) => i.tokenHash === hash);
        if (!inv) throw new Error('Invitation not found or invalid');
        if (inv.revokedAt !== null) throw new Error('Invitation link has been revoked');
        if (Date.parse(inv.expiresAt) < Date.now()) throw new Error('Invitation link has expired');

        const group = server.groups.get(inv.groupId);
        if (!group || group.deletedAt !== null) throw new Error('Group no longer exists');

        const existing = server.getActorMember(group.id, userId);
        if (existing) return { group, member: existing };

        const now = new Date().toISOString();
        const newMember: GroupMemberRecord = {
          id: memberId,
          groupId: group.id,
          userId,
          displayName: displayName.trim() || 'Guest',
          memberCount: 1,
          role: 'member',
          status: 'active',
          revision: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        server.members.set(newMember.id, newMember);
        server.invites.set(inv.id, { ...inv, useCount: inv.useCount + 1 });
        server.notifyGroupChanged(group.id);
        return { group, member: newMember };
      },

      async listMyGroups(): Promise<GroupRecord[]> {
        return Array.from(server.groups.values()).filter(
          (g) => g.deletedAt === null && server.isMember(g.id, userId),
        );
      },

      async pullGroupDelta(groupId: string, sinceIso: string): Promise<RemoteGroupDelta> {
        if (!server.isMember(groupId, userId)) {
          throw new Error('42501: Not authorized to access this group');
        }
        const sinceMs = Date.parse(sinceIso) || 0;
        return {
          serverTime: new Date().toISOString(),
          group: server.groups.get(groupId) ?? null,
          members: Array.from(server.members.values()).filter(
            (m) => m.groupId === groupId && Date.parse(m.updatedAt) >= sinceMs,
          ),
          expenses: Array.from(server.expenses.values()).filter(
            (b) => b.expense.groupId === groupId && Date.parse(b.expense.updatedAt) >= sinceMs,
          ),
          settlements: Array.from(server.settlements.values()).filter(
            (s) => s.groupId === groupId && Date.parse(s.updatedAt) >= sinceMs,
          ),
          invites: server.isAdmin(groupId, userId)
            ? Array.from(server.invites.values()).filter((i) => i.groupId === groupId)
            : [],
          activityLogs: server.activityLogs.filter(
            (a) => a.groupId === groupId && Date.parse(a.createdAt) >= sinceMs,
          ),
        };
      },

      subscribeToRealtime(groupIds, onGroupChanged) {
        const subId = generateUuid();
        const set = new Set(groupIds);
        server.realtimeSubscribers.set(subId, (gid) => {
          if (set.has(gid)) onGroupChanged(gid);
        });
        return () => {
          server.realtimeSubscribers.delete(subId);
        };
      },
    };
  }
}

describe('Multi-User Sync, Idempotency, Conflicts, Tombstones, Invite Auth & RLS Isolation', () => {
  it('syncs two independent guest users, prevents duplicates, resolves concurrent conflicts deterministically, and enforces RLS/invite security', async () => {
    const server = new SimulatedAuthoritativeBackend();
    const userA = generateUuid();
    const userB = generateUuid();
    const attackerUserC = generateUuid();

    const repoA = new DexieRepository(`user_a_${generateUuid()}`);
    const repoB = new DexieRepository(`user_b_${generateUuid()}`);
    await repoA.init();
    await repoB.init();

    const gatewayA = server.asUser(userA);
    const gatewayB = server.asUser(userB);
    const gatewayC = server.asUser(attackerUserC);

    const syncA = new SyncEngine(repoA, gatewayA);
    const syncB = new SyncEngine(repoB, gatewayB);

    // 1. User A creates group offline and adds an offline expense before going online
    const groupId = generateUuid();
    const memberAId = generateUuid();
    const inviteId = generateUuid();
    const tokenPair = await generateInviteTokenPair();

    await repoA.createGroupOfflineFirst({
      groupId,
      name: 'Flat 402 Expenses',
      type: 'home',
      currency: 'INR',
      ownerUserId: userA,
      ownerMemberId: memberAId,
      ownerDisplayName: 'Riya',
      allowMemberEditAll: true,
      inviteId,
      inviteTokenHash: tokenPair.tokenHash,
      inviteRawTokenLocal: tokenPair.rawToken,
      inviteCodeHint: tokenPair.codeHint,
      inviteExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      initialFriendNames: [],
    });

    const expId = generateUuid();
    const now = new Date().toISOString();
    await repoA.upsertExpenseLocal(
      {
        expense: {
          id: expId,
          groupId,
          description: 'WiFi Bill',
          amountMinor: 100000,
          currency: 'INR',
          paidByMemberId: memberAId,
          createdByUserId: userA,
          category: 'bills',
          expenseDate: '2026-12-27',
          notes: '',
          receiptRef: null,
          splitMethod: 'equal',
          revision: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        payers: [{ id: generateUuid(), expenseId: expId, groupId, memberId: memberAId, amountMinor: 100000 }],
        splits: [{ id: generateUuid(), expenseId: expId, groupId, memberId: memberAId, owedMinor: 100000, shareValue: 1, included: true }],
      },
      true,
      userA,
      memberAId,
    );

    // User A comes online -> syncs outbox to server
    await syncA.syncAll(true);
    expect(await repoA.listOutbox()).toHaveLength(0);

    // 2. RLS Isolation test: Attacker User C (non-member) CANNOT access group data!
    await expect(gatewayC.pullGroupDelta(groupId, '1970-01-01T00:00:00.000Z')).rejects.toThrow(
      /Not authorized/,
    );
    await expect(
      gatewayC.upsertExpense(
        generateUuid(),
        {
          expense: {
            id: generateUuid(),
            groupId,
            description: 'Fake Injection',
            amountMinor: 50000,
            currency: 'INR',
            paidByMemberId: memberAId,
            createdByUserId: attackerUserC,
            category: 'other',
            expenseDate: '2026-12-27',
            notes: '',
            receiptRef: null,
            splitMethod: 'equal',
            revision: 1,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
          },
          payers: [{ id: generateUuid(), expenseId: 'x', groupId, memberId: memberAId, amountMinor: 50000 }],
          splits: [{ id: generateUuid(), expenseId: 'x', groupId, memberId: memberAId, owedMinor: 50000, shareValue: 1, included: true }],
        },
        0,
        false,
      ),
    ).rejects.toThrow(/Not an active member/);

    // 3. Invite security: invalid token fails, valid token lets User B join
    await expect(gatewayB.joinGroupByInvite('sk_invalid_token_1234', 'Kabir', generateUuid())).rejects.toThrow(
      /not found/i,
    );

    const memberBId = generateUuid();
    const joined = await gatewayB.joinGroupByInvite(tokenPair.rawToken, 'Kabir', memberBId);
    await repoB.applyRemoteJoinedGroup(joined.group, joined.member);
    await syncB.syncAll(true);

    expect(await repoB.listMembers(groupId)).toHaveLength(2);
    expect(await repoB.listExpenses(groupId)).toHaveLength(1);

    // 4. Duplicate sync operation idempotency check
    const dupMutationId = generateUuid();
    const sharedExpId = generateUuid();
    const sharedBundle: ExpenseBundle = {
      expense: {
        id: sharedExpId,
        groupId,
        description: 'Groceries',
        amountMinor: 60000,
        currency: 'INR',
        paidByMemberId: memberBId,
        createdByUserId: userB,
        category: 'groceries',
        expenseDate: '2026-12-27',
        notes: '',
        receiptRef: null,
        splitMethod: 'equal',
        revision: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
      payers: [{ id: generateUuid(), expenseId: sharedExpId, groupId, memberId: memberBId, amountMinor: 60000 }],
      splits: [
        { id: generateUuid(), expenseId: sharedExpId, groupId, memberId: memberAId, owedMinor: 30000, shareValue: 1, included: true },
        { id: generateUuid(), expenseId: sharedExpId, groupId, memberId: memberBId, owedMinor: 30000, shareValue: 1, included: true },
      ],
    };

    const logsBefore = server.activityLogs.length;
    await gatewayB.upsertExpense(dupMutationId, sharedBundle, 0, false);
    await gatewayB.upsertExpense(dupMutationId, sharedBundle, 0, false); // Replayed retry!
    expect(server.activityLogs.length).toBe(logsBefore + 1);

    // Both A & B pull latest state (both have sharedExp at revision 1)
    await syncA.syncAll(true);
    await syncB.syncAll(true);

    const aGroceries = await repoA.getExpense(sharedExpId);
    const bGroceries = await repoB.getExpense(sharedExpId);
    expect(aGroceries?.expense.revision).toBe(1);
    expect(bGroceries?.expense.revision).toBe(1);

    // 5. Concurrent conflict resolution: A and B both edit 'Groceries' offline at revision 1
    await repoA.upsertExpenseLocal(
      { ...aGroceries!, expense: { ...aGroceries!.expense, description: 'Groceries (Riya Edit)' } },
      false,
      userA,
      memberAId,
    );
    await repoB.upsertExpenseLocal(
      { ...bGroceries!, expense: { ...bGroceries!.expense, description: 'Groceries (Kabir Stale Edit)' } },
      false,
      userB,
      memberBId,
    );

    // A syncs first -> server revision becomes 2
    await syncA.syncAll(true);
    expect((await repoA.getExpense(sharedExpId))?.expense.revision).toBe(2);

    // B syncs second with stale expectedRevision=1 -> conflict detected, deterministic resolution converges B to A's rev 2!
    await syncB.syncAll(true);
    expect(syncB.getState().conflicts).toHaveLength(1);
    expect((await repoB.getExpense(sharedExpId))?.expense.description).toBe('Groceries (Riya Edit)');
    expect((await repoB.getExpense(sharedExpId))?.expense.revision).toBe(2);
    expect(await repoB.listOutbox()).toHaveLength(0);

    // 6. Deleted record tombstone propagation & balance convergence
    await repoA.softDeleteExpenseLocal(sharedExpId, userA, memberAId);
    await syncA.syncAll(true);
    await syncB.syncAll(true);
    expect(await repoB.listExpenses(groupId, false)).toHaveLength(1); // Only WiFi Bill remains

    const balA = calculateGroupBalances(
      'INR',
      await repoA.listMembers(groupId),
      await repoA.listExpenses(groupId),
      await repoA.listSettlements(groupId),
    );
    const balB = calculateGroupBalances(
      'INR',
      await repoB.listMembers(groupId),
      await repoB.listExpenses(groupId),
      await repoB.listSettlements(groupId),
    );
    expect(balA.totalGroupExpensesMinor).toBe(balB.totalGroupExpensesMinor);

    // 7. Invite revocation + rate limiting check
    await repoA.revokeGroupInvitesLocal(groupId, userA, memberAId);
    await syncA.syncAll(true);
    await expect(
      gatewayC.joinGroupByInvite(tokenPair.rawToken, 'LateUser', generateUuid()),
    ).rejects.toThrow(/revoked/i);

    for (let i = 0; i < 15; i += 1) {
      await expect(
        gatewayC.joinGroupByInvite(`sk_bruteforce_${i}_0000`, 'Brute', generateUuid()),
      ).rejects.toThrow();
    }
    await expect(
      gatewayC.joinGroupByInvite(tokenPair.rawToken, 'Blocked', generateUuid()),
    ).rejects.toThrow(/Too many invite attempts/i);

    // 8. Group soft-deletion tombstone propagation to all other members
    const activeGroupOnA = (await repoA.getGroup(groupId))!;
    await repoA.saveGroupUpdate(activeGroupOnA, userA, memberAId, true);
    await syncA.syncAll(true);
    await syncB.syncAll(true);
    expect(await repoA.listGroups(false)).toHaveLength(0);
    expect(await repoB.listGroups(false)).toHaveLength(0);
  });
});

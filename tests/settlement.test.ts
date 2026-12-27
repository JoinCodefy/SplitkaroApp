import { describe, expect, it } from 'vitest';
import { calculateGroupBalances } from '@/domain/settlement';
import { calculateExpenseSplits } from '@/domain/splitting';
import type { ExpenseBundle, GroupMemberRecord, SettlementRecord } from '@/domain/types';

function makeMember(id: string, name: string, memberCount = 1): GroupMemberRecord {
  return {
    id,
    groupId: 'g-1',
    userId: null,
    displayName: name,
    memberCount,
    role: 'member',
    status: 'active',
    revision: 1,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    deletedAt: null,
  };
}

describe('Balance & Settlement Optimization Engine', () => {
  const alice = makeMember('m-1', 'Alice');
  const bob = makeMember('m-2', 'Bob');
  const charlie = makeMember('m-3', 'Charlie');
  const diana = makeMember('m-4', 'Diana');

  it('calculates net balances across multiple expenses, unequal splits, and partial settlements without modifying expenses', () => {
    const splitRes1 = calculateExpenseSplits(120000, 'equal', [
      { memberId: alice.id, included: true, shareValue: 1 },
      { memberId: bob.id, included: true, shareValue: 1 },
      { memberId: charlie.id, included: true, shareValue: 1 },
    ]);
    expect(splitRes1.ok).toBe(true);
    if (!splitRes1.ok) return;

    const expense1: ExpenseBundle = {
      expense: {
        id: 'e-1',
        groupId: 'g-1',
        description: 'Goa Villa',
        amountMinor: 120000,
        currency: 'INR',
        paidByMemberId: alice.id,
        createdByUserId: 'u-1',
        category: 'hotel',
        expenseDate: '2026-12-20',
        notes: '',
        receiptRef: null,
        splitMethod: 'equal',
        revision: 1,
        createdAt: '2026-12-20T10:00:00.000Z',
        updatedAt: '2026-12-20T10:00:00.000Z',
        deletedAt: null,
      },
      payers: [{ id: 'p-1', expenseId: 'e-1', groupId: 'g-1', memberId: alice.id, amountMinor: 120000 }],
      splits: splitRes1.splits.map((s, idx) => ({
        id: `s-1-${idx}`,
        expenseId: 'e-1',
        groupId: 'g-1',
        ...s,
      })),
    };

    // Expense 2: Bob pays 30000 for Bob(10000) & Charlie(20000)
    const expense2: ExpenseBundle = {
      expense: {
        id: 'e-2',
        groupId: 'g-1',
        description: 'Scooter Petrol',
        amountMinor: 30000,
        currency: 'INR',
        paidByMemberId: bob.id,
        createdByUserId: 'u-1',
        category: 'petrol',
        expenseDate: '2026-12-21',
        notes: '',
        receiptRef: null,
        splitMethod: 'unequal',
        revision: 1,
        createdAt: '2026-12-21T10:00:00.000Z',
        updatedAt: '2026-12-21T10:00:00.000Z',
        deletedAt: null,
      },
      payers: [{ id: 'p-2', expenseId: 'e-2', groupId: 'g-1', memberId: bob.id, amountMinor: 30000 }],
      splits: [
        { id: 's-2-1', expenseId: 'e-2', groupId: 'g-1', memberId: bob.id, owedMinor: 10000, shareValue: 10000, included: true },
        { id: 's-2-2', expenseId: 'e-2', groupId: 'g-1', memberId: charlie.id, owedMinor: 20000, shareValue: 20000, included: true },
      ],
    };

    const expensesSnapshotBefore = JSON.stringify([expense1, expense2]);

    // Partial settlement: Charlie pays Alice 25000 (out of 60000 owed)
    const settlements: SettlementRecord[] = [
      {
        id: 'st-1',
        groupId: 'g-1',
        fromMemberId: charlie.id,
        toMemberId: alice.id,
        amountMinor: 25000,
        currency: 'INR',
        settledAt: '2026-12-22T12:00:00.000Z',
        notes: 'UPI partial',
        createdByUserId: 'u-1',
        revision: 1,
        createdAt: '2026-12-22T12:00:00.000Z',
        updatedAt: '2026-12-22T12:00:00.000Z',
        deletedAt: null,
      },
    ];

    const report = calculateGroupBalances('INR', [alice, bob, charlie], [expense1, expense2], settlements);

    // Original expense records remain completely untouched!
    expect(JSON.stringify([expense1, expense2])).toBe(expensesSnapshotBefore);
    expect(report.totalGroupExpensesMinor).toBe(150000);
    expect(report.totalRecordedSettlementsMinor).toBe(25000);
    expect(report.isBalanced).toBe(true);

    // Alice: paid 120000, share 40000, received 25000 -> +55000
    // Bob: paid 30000, share 50000 -> -20000
    // Charlie: paid 0, share 60000, settled 25000 -> -35000
    const byId = new Map(report.memberBalances.map((b) => [b.memberId, b.netBalanceMinor]));
    expect(byId.get(alice.id)).toBe(55000);
    expect(byId.get(bob.id)).toBe(-20000);
    expect(byId.get(charlie.id)).toBe(-35000);

    expect(report.suggestedSettlements).toEqual([
      {
        fromMemberId: charlie.id,
        fromDisplayName: 'Charlie',
        toMemberId: alice.id,
        toDisplayName: 'Alice',
        amountMinor: 35000,
        currency: 'INR',
      },
      {
        fromMemberId: bob.id,
        fromDisplayName: 'Bob',
        toMemberId: alice.id,
        toDisplayName: 'Alice',
        amountMinor: 20000,
        currency: 'INR',
      },
    ]);
  });

  it('minimizes transactions by matching exact creditor/debtor pairs first', () => {
    const members = [alice, bob, charlie, diana];
    // Net balances: Alice +5000, Bob +3000, Charlie -3000, Diana -5000
    // Exact pairs (Charlie->Bob 3000, Diana->Alice 5000) produce 2 optimal transfers instead of 3!
    const expenses: ExpenseBundle[] = [
      {
        expense: {
          id: 'e-opt-1',
          groupId: 'g-1',
          description: 'Hotel',
          amountMinor: 10000,
          currency: 'INR',
          paidByMemberId: alice.id,
          createdByUserId: 'u-1',
          category: 'hotel',
          expenseDate: '2026-12-20',
          notes: '',
          receiptRef: null,
          splitMethod: 'unequal',
          revision: 1,
          createdAt: '2026-12-20T00:00:00Z',
          updatedAt: '2026-12-20T00:00:00Z',
          deletedAt: null,
        },
        payers: [{ id: 'p-a', expenseId: 'e-opt-1', groupId: 'g-1', memberId: alice.id, amountMinor: 10000 }],
        splits: [
          { id: 's-a', expenseId: 'e-opt-1', groupId: 'g-1', memberId: alice.id, owedMinor: 5000, shareValue: 5000, included: true },
          { id: 's-d', expenseId: 'e-opt-1', groupId: 'g-1', memberId: diana.id, owedMinor: 5000, shareValue: 5000, included: true },
        ],
      },
      {
        expense: {
          id: 'e-opt-2',
          groupId: 'g-1',
          description: 'Cab',
          amountMinor: 6000,
          currency: 'INR',
          paidByMemberId: bob.id,
          createdByUserId: 'u-1',
          category: 'transport',
          expenseDate: '2026-12-20',
          notes: '',
          receiptRef: null,
          splitMethod: 'unequal',
          revision: 1,
          createdAt: '2026-12-20T00:00:00Z',
          updatedAt: '2026-12-20T00:00:00Z',
          deletedAt: null,
        },
        payers: [{ id: 'p-b', expenseId: 'e-opt-2', groupId: 'g-1', memberId: bob.id, amountMinor: 6000 }],
        splits: [
          { id: 's-b', expenseId: 'e-opt-2', groupId: 'g-1', memberId: bob.id, owedMinor: 3000, shareValue: 3000, included: true },
          { id: 's-c', expenseId: 'e-opt-2', groupId: 'g-1', memberId: charlie.id, owedMinor: 3000, shareValue: 3000, included: true },
        ],
      },
    ];

    const report = calculateGroupBalances('INR', members, expenses, []);
    expect(report.suggestedSettlements).toHaveLength(2);
    expect(report.suggestedSettlements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ fromMemberId: charlie.id, toMemberId: bob.id, amountMinor: 3000 }),
        expect.objectContaining({ fromMemberId: diana.id, toMemberId: alice.id, amountMinor: 5000 }),
      ]),
    );
  });

  it('keeps different group currencies strictly isolated and handles rounding edge cases cleanly', () => {
    const split7 = calculateExpenseSplits(100, 'equal', [
      { memberId: alice.id, included: true, shareValue: 1 },
      { memberId: bob.id, included: true, shareValue: 1 },
      { memberId: charlie.id, included: true, shareValue: 1 },
    ]);
    expect(split7.ok).toBe(true);
    if (!split7.ok) return;

    const inrExp: ExpenseBundle = {
      expense: {
        id: 'e-inr',
        groupId: 'g-1',
        description: 'Chai',
        amountMinor: 100,
        currency: 'INR',
        paidByMemberId: alice.id,
        createdByUserId: 'u-1',
        category: 'food',
        expenseDate: '2026-12-20',
        notes: '',
        receiptRef: null,
        splitMethod: 'equal',
        revision: 1,
        createdAt: '2026-12-20T00:00:00Z',
        updatedAt: '2026-12-20T00:00:00Z',
        deletedAt: null,
      },
      payers: [{ id: 'p-1', expenseId: 'e-inr', groupId: 'g-1', memberId: alice.id, amountMinor: 100 }],
      splits: split7.splits.map((s, i) => ({ id: `s-${i}`, expenseId: 'e-inr', groupId: 'g-1', ...s })),
    };

    const usdExp: ExpenseBundle = {
      ...inrExp,
      expense: { ...inrExp.expense, id: 'e-usd', currency: 'USD', amountMinor: 5000 },
      payers: [{ id: 'p-2', expenseId: 'e-usd', groupId: 'g-1', memberId: bob.id, amountMinor: 5000 }],
    };

    const inrReport = calculateGroupBalances('INR', [alice, bob, charlie], [inrExp, usdExp], []);
    expect(inrReport.totalGroupExpensesMinor).toBe(100);
    expect(inrReport.isBalanced).toBe(true);
  });
});

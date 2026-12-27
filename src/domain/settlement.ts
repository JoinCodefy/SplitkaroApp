import type {
  CurrencyCode,
  ExpenseBundle,
  GroupMemberRecord,
  SettlementRecord,
} from './types';

export interface MemberBalanceSummary {
  memberId: string;
  displayName: string;
  totalPaidMinor: number;
  totalShareMinor: number;
  settlementPaidMinor: number;
  settlementReceivedMinor: number;
  /**
   * Positive = other members owe this member.
   * Negative = this member owes other members.
   * Formula: (totalPaid - totalShare) + (settlementPaid - settlementReceived)
   */
  netBalanceMinor: number;
}

export interface SuggestedSettlement {
  fromMemberId: string;
  fromDisplayName: string;
  toMemberId: string;
  toDisplayName: string;
  amountMinor: number;
  currency: CurrencyCode;
}

export interface GroupBalanceReport {
  currency: CurrencyCode;
  totalGroupExpensesMinor: number;
  totalRecordedSettlementsMinor: number;
  memberBalances: MemberBalanceSummary[];
  suggestedSettlements: SuggestedSettlement[];
  isBalanced: boolean;
}

/**
 * Pure, deterministic group balance & minimum-transfer settlement optimizer.
 * - Never mutates original expense records when settlements occur.
 * - Operates strictly in integer minor currency units.
 * - First eliminates exact equal-and-opposite creditor/debtor pairs, then
 *   applies greedy max-creditor <-> max-debtor matching to minimize practical transfers.
 */
export function calculateGroupBalances(
  currency: CurrencyCode,
  members: GroupMemberRecord[],
  expenses: ExpenseBundle[],
  settlements: SettlementRecord[],
): GroupBalanceReport {
  const memberMap = new Map<string, GroupMemberRecord>();
  for (const m of members) {
    if (!m.deletedAt) {
      memberMap.set(m.id, m);
    }
  }

  const paidMap = new Map<string, number>();
  const shareMap = new Map<string, number>();
  const settlementPaidMap = new Map<string, number>();
  const settlementReceivedMap = new Map<string, number>();

  const ensureMember = (memberId: string) => {
    if (!paidMap.has(memberId)) paidMap.set(memberId, 0);
    if (!shareMap.has(memberId)) shareMap.set(memberId, 0);
    if (!settlementPaidMap.has(memberId)) settlementPaidMap.set(memberId, 0);
    if (!settlementReceivedMap.has(memberId)) settlementReceivedMap.set(memberId, 0);
  };

  for (const m of memberMap.values()) {
    ensureMember(m.id);
  }

  let totalGroupExpensesMinor = 0;

  for (const bundle of expenses) {
    const exp = bundle.expense;
    if (exp.deletedAt !== null) continue;
    if (exp.currency !== currency) continue;

    totalGroupExpensesMinor += exp.amountMinor;

    if (bundle.payers.length > 0) {
      for (const p of bundle.payers) {
        ensureMember(p.memberId);
        paidMap.set(p.memberId, (paidMap.get(p.memberId) ?? 0) + p.amountMinor);
      }
    } else {
      ensureMember(exp.paidByMemberId);
      paidMap.set(
        exp.paidByMemberId,
        (paidMap.get(exp.paidByMemberId) ?? 0) + exp.amountMinor,
      );
    }

    for (const s of bundle.splits) {
      ensureMember(s.memberId);
      shareMap.set(s.memberId, (shareMap.get(s.memberId) ?? 0) + s.owedMinor);
    }
  }

  let totalRecordedSettlementsMinor = 0;

  for (const st of settlements) {
    if (st.deletedAt !== null) continue;
    if (st.currency !== currency) continue;
    if (st.fromMemberId === st.toMemberId || st.amountMinor <= 0) continue;

    totalRecordedSettlementsMinor += st.amountMinor;
    ensureMember(st.fromMemberId);
    ensureMember(st.toMemberId);

    settlementPaidMap.set(
      st.fromMemberId,
      (settlementPaidMap.get(st.fromMemberId) ?? 0) + st.amountMinor,
    );
    settlementReceivedMap.set(
      st.toMemberId,
      (settlementReceivedMap.get(st.toMemberId) ?? 0) + st.amountMinor,
    );
  }

  const allMemberIds = Array.from(paidMap.keys());
  const memberBalances: MemberBalanceSummary[] = allMemberIds.map((memberId) => {
    const totalPaidMinor = paidMap.get(memberId) ?? 0;
    const totalShareMinor = shareMap.get(memberId) ?? 0;
    const settlementPaidMinor = settlementPaidMap.get(memberId) ?? 0;
    const settlementReceivedMinor = settlementReceivedMap.get(memberId) ?? 0;
    const netBalanceMinor =
      totalPaidMinor - totalShareMinor + (settlementPaidMinor - settlementReceivedMinor);

    return {
      memberId,
      displayName: memberMap.get(memberId)?.displayName ?? 'Former Member',
      totalPaidMinor,
      totalShareMinor,
      settlementPaidMinor,
      settlementReceivedMinor,
      netBalanceMinor,
    };
  });

  // Sort for predictable UI display: highest net creditor first, then name
  memberBalances.sort((a, b) => {
    if (b.netBalanceMinor !== a.netBalanceMinor) {
      return b.netBalanceMinor - a.netBalanceMinor;
    }
    return a.displayName.localeCompare(b.displayName);
  });

  const netSum = memberBalances.reduce((acc, m) => acc + m.netBalanceMinor, 0);
  const suggestedSettlements = computeMinimalSettlements(currency, memberBalances);

  return {
    currency,
    totalGroupExpensesMinor,
    totalRecordedSettlementsMinor,
    memberBalances,
    suggestedSettlements,
    isBalanced: netSum === 0,
  };
}

export function computeMinimalSettlements(
  currency: CurrencyCode,
  balances: MemberBalanceSummary[],
): SuggestedSettlement[] {
  const creditors = balances
    .filter((b) => b.netBalanceMinor > 0)
    .map((b) => ({ memberId: b.memberId, displayName: b.displayName, amount: b.netBalanceMinor }))
    .sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));

  const debtors = balances
    .filter((b) => b.netBalanceMinor < 0)
    .map((b) => ({ memberId: b.memberId, displayName: b.displayName, amount: -b.netBalanceMinor }))
    .sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));

  const transfers: SuggestedSettlement[] = [];

  // Pass 1: Match exact equal creditor/debtor pairs first to avoid unnecessary splits
  for (const debtor of debtors) {
    if (debtor.amount === 0) continue;
    const exactCreditor = creditors.find((c) => c.amount === debtor.amount);
    if (exactCreditor) {
      transfers.push({
        fromMemberId: debtor.memberId,
        fromDisplayName: debtor.displayName,
        toMemberId: exactCreditor.memberId,
        toDisplayName: exactCreditor.displayName,
        amountMinor: debtor.amount,
        currency,
      });
      debtor.amount = 0;
      exactCreditor.amount = 0;
    }
  }

  // Pass 2: Greedy max-creditor / max-debtor reduction
  while (true) {
    const activeCreditors = creditors
      .filter((c) => c.amount > 0)
      .sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));
    const activeDebtors = debtors
      .filter((d) => d.amount > 0)
      .sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));

    if (activeCreditors.length === 0 || activeDebtors.length === 0) {
      break;
    }

    const topCreditor = activeCreditors[0];
    const topDebtor = activeDebtors[0];
    const transferAmount = Math.min(topCreditor.amount, topDebtor.amount);

    if (transferAmount <= 0) break;

    transfers.push({
      fromMemberId: topDebtor.memberId,
      fromDisplayName: topDebtor.displayName,
      toMemberId: topCreditor.memberId,
      toDisplayName: topCreditor.displayName,
      amountMinor: transferAmount,
      currency,
    });

    topCreditor.amount -= transferAmount;
    topDebtor.amount -= transferAmount;
  }

  return transfers;
}

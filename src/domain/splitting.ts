import type { SplitMethod } from './types';

export interface SplitParticipantInput {
  memberId: string;
  included: boolean;
  /**
   * Method-specific integer input:
   * - equal: ignored
   * - unequal / exact: integer minor currency units
   * - percentage: integer basis points (100.00% = 10000)
   * - shares: non-negative integer share count
   */
  shareValue: number;
}

export interface ComputedSplit {
  memberId: string;
  owedMinor: number;
  shareValue: number;
  included: boolean;
}

export interface SplitCalculationError {
  code:
    | 'INVALID_AMOUNT'
    | 'NO_INCLUDED_MEMBERS'
    | 'EXACT_SUM_MISMATCH'
    | 'PERCENTAGE_SUM_MISMATCH'
    | 'INVALID_SHARE_VALUE'
    | 'ZERO_TOTAL_SHARES'
    | 'DUPLICATE_MEMBER';
  message: string;
  deltaMinor?: number;
  deltaBps?: number;
}

export type SplitCalculationResult =
  | { ok: true; splits: ComputedSplit[] }
  | { ok: false; error: SplitCalculationError };

export interface PayerInput {
  memberId: string;
  amountMinor: number;
}

export type PayerValidationResult =
  | { ok: true; payers: PayerInput[]; primaryPaidByMemberId: string }
  | { ok: false; error: string };

/**
 * Largest-Remainder (Hamilton) integer apportionment using BigInt arithmetic.
 * Guarantees sum(allocations) === totalMinor with zero floating-point operations.
 * Deterministic tie-breaking by original participant order (or sorted memberId when requested).
 */
export function allocateByIntegerWeights(
  totalMinor: number,
  weightedParticipants: { memberId: string; weight: number }[],
): Map<string, number> {
  const result = new Map<string, number>();
  if (weightedParticipants.length === 0) {
    return result;
  }

  const totalBig = BigInt(totalMinor);
  const totalWeightBig = weightedParticipants.reduce((acc, p) => acc + BigInt(p.weight), 0n);
  if (totalWeightBig <= 0n) {
    return result;
  }

  const rows = weightedParticipants.map((p, index) => {
    const numerator = totalBig * BigInt(p.weight);
    const quotient = numerator / totalWeightBig;
    const remainder = numerator % totalWeightBig;
    return {
      memberId: p.memberId,
      index,
      base: Number(quotient),
      remainder,
    };
  });

  const allocatedBase = rows.reduce((acc, r) => acc + r.base, 0);
  let remaining = totalMinor - allocatedBase;

  // Deterministic tie-break: largest remainder first, then memberId lexicographically
  const ranked = [...rows].sort((a, b) => {
    if (a.remainder !== b.remainder) {
      return a.remainder > b.remainder ? -1 : 1;
    }
    return a.memberId.localeCompare(b.memberId);
  });

  for (let i = 0; i < ranked.length && remaining > 0; i += 1) {
    ranked[i].base += 1;
    remaining -= 1;
  }

  for (const row of rows) {
    result.set(row.memberId, row.base);
  }

  return result;
}

/**
 * Computes exact integer minor-unit splits for an expense.
 * Guarantees that sum(owedMinor) === amountMinor when ok: true.
 */
export function calculateExpenseSplits(
  amountMinor: number,
  method: SplitMethod,
  participants: SplitParticipantInput[],
): SplitCalculationResult {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    return {
      ok: false,
      error: { code: 'INVALID_AMOUNT', message: 'Expense amount must be a positive integer in minor units.' },
    };
  }

  const seen = new Set<string>();
  for (const p of participants) {
    if (seen.has(p.memberId)) {
      return {
        ok: false,
        error: { code: 'DUPLICATE_MEMBER', message: 'Duplicate member in split participants.' },
      };
    }
    seen.add(p.memberId);
  }

  const active = participants.filter((p) => p.included);
  if (active.length === 0) {
    return {
      ok: false,
      error: { code: 'NO_INCLUDED_MEMBERS', message: 'Select at least one member to split this expense.' },
    };
  }

  const owedByMember = new Map<string, number>();

  if (method === 'equal') {
    const weighted = active.map((p) => ({ memberId: p.memberId, weight: 1 }));
    const allocated = allocateByIntegerWeights(amountMinor, weighted);
    for (const p of active) {
      owedByMember.set(p.memberId, allocated.get(p.memberId) ?? 0);
    }
  } else if (method === 'unequal' || method === 'exact') {
    let sum = 0;
    for (const p of active) {
      if (!Number.isSafeInteger(p.shareValue) || p.shareValue < 0) {
        return {
          ok: false,
          error: { code: 'INVALID_SHARE_VALUE', message: 'Split amounts must be non-negative.' },
        };
      }
      sum += p.shareValue;
      owedByMember.set(p.memberId, p.shareValue);
    }
    if (sum !== amountMinor) {
      return {
        ok: false,
        error: {
          code: 'EXACT_SUM_MISMATCH',
          message: 'Exact split amounts must add up to the total expense amount.',
          deltaMinor: amountMinor - sum,
        },
      };
    }
  } else if (method === 'percentage') {
    let totalBps = 0;
    for (const p of active) {
      if (!Number.isSafeInteger(p.shareValue) || p.shareValue < 0) {
        return {
          ok: false,
          error: { code: 'INVALID_SHARE_VALUE', message: 'Percentages must be non-negative.' },
        };
      }
      totalBps += p.shareValue;
    }
    if (totalBps !== 10000) {
      return {
        ok: false,
        error: {
          code: 'PERCENTAGE_SUM_MISMATCH',
          message: 'Percentages must total 100.00%.',
          deltaBps: 10000 - totalBps,
        },
      };
    }
    const weighted = active.map((p) => ({ memberId: p.memberId, weight: p.shareValue }));
    const allocated = allocateByIntegerWeights(amountMinor, weighted);
    for (const p of active) {
      owedByMember.set(p.memberId, allocated.get(p.memberId) ?? 0);
    }
  } else if (method === 'shares') {
    let totalShares = 0;
    for (const p of active) {
      if (!Number.isSafeInteger(p.shareValue) || p.shareValue < 0) {
        return {
          ok: false,
          error: { code: 'INVALID_SHARE_VALUE', message: 'Shares must be non-negative integers.' },
        };
      }
      totalShares += p.shareValue;
    }
    if (totalShares <= 0) {
      return {
        ok: false,
        error: { code: 'ZERO_TOTAL_SHARES', message: 'Total shares must be greater than zero.' },
      };
    }
    const weighted = active.map((p) => ({ memberId: p.memberId, weight: p.shareValue }));
    const allocated = allocateByIntegerWeights(amountMinor, weighted);
    for (const p of active) {
      owedByMember.set(p.memberId, allocated.get(p.memberId) ?? 0);
    }
  }

  const splits: ComputedSplit[] = participants.map((p) => {
    const owedMinor = p.included ? (owedByMember.get(p.memberId) ?? 0) : 0;
    return {
      memberId: p.memberId,
      owedMinor,
      shareValue:
        method === 'equal'
          ? p.included
            ? 1
            : 0
          : method === 'unequal' || method === 'exact'
            ? owedMinor
            : p.included
              ? p.shareValue
              : 0,
      included: p.included,
    };
  });

  return { ok: true, splits };
}

/**
 * Validates single or multiple payers and returns normalized positive payer rows.
 */
export function validateExpensePayers(
  amountMinor: number,
  payers: PayerInput[],
): PayerValidationResult {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    return { ok: false, error: 'Expense amount must be greater than zero.' };
  }

  const positive = payers.filter((p) => p.amountMinor > 0);
  if (positive.length === 0) {
    return { ok: false, error: 'At least one payer with a positive amount is required.' };
  }

  const seen = new Set<string>();
  let sum = 0;
  let primary = positive[0];

  for (const p of positive) {
    if (seen.has(p.memberId)) {
      return { ok: false, error: 'Duplicate payer entry detected.' };
    }
    if (!Number.isSafeInteger(p.amountMinor) || p.amountMinor <= 0) {
      return { ok: false, error: 'Payer amount must be a positive integer.' };
    }
    seen.add(p.memberId);
    sum += p.amountMinor;
    if (p.amountMinor > primary.amountMinor) {
      primary = p;
    }
  }

  if (sum !== amountMinor) {
    return { ok: false, error: 'Total paid by payers must equal the expense amount.' };
  }

  return {
    ok: true,
    payers: positive,
    primaryPaidByMemberId: primary.memberId,
  };
}

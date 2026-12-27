import { describe, expect, it } from 'vitest';
import { PRIMARY_GROUP_TYPES, resolveExpenseDescription } from '@/domain/categories';
import {
  formatMoney,
  minorToInputString,
  parseMoneyToMinor,
  parsePercentageToBps,
} from '@/domain/money';
import { calculateExpenseSplits, validateExpensePayers } from '@/domain/splitting';

describe('Money Formatting & Integer Parsing (Zero Floating Point)', () => {
  it('parses decimal strings to exact minor units without IEEE-754 drift', () => {
    expect(parseMoneyToMinor('19.99', 'INR')).toEqual({ ok: true, amountMinor: 1999 });
    expect(parseMoneyToMinor('₹1,23,456.78', 'INR')).toEqual({
      ok: true,
      amountMinor: 12345678,
    });
    expect(parseMoneyToMinor('0.01', 'USD')).toEqual({ ok: true, amountMinor: 1 });
    expect(parseMoneyToMinor('500', 'JPY')).toEqual({ ok: true, amountMinor: 500 });
    expect(parseMoneyToMinor('500.5', 'JPY')).toEqual({
      ok: false,
      error: 'too_many_decimals',
    });
    expect(parseMoneyToMinor('12.345', 'INR')).toEqual({
      ok: false,
      error: 'too_many_decimals',
    });
    expect(parseMoneyToMinor('-50', 'INR')).toEqual({ ok: false, error: 'invalid_format' });
  });

  it('formats INR with Indian numbering system and zero-decimal currencies properly', () => {
    expect(formatMoney(12345678, 'INR')).toBe('₹1,23,456.78');
    expect(formatMoney(-45000, 'INR')).toBe('-₹450.00');
    expect(formatMoney(150000, 'USD')).toBe('$1,500.00');
    expect(formatMoney(2500, 'JPY')).toBe('¥2,500');
    expect(minorToInputString(10050, 'INR')).toBe('100.50');
    expect(minorToInputString(10000, 'INR')).toBe('100');
  });

  it('parses percentage strings to exact basis points', () => {
    expect(parsePercentageToBps('33.33')).toEqual({ ok: true, bps: 3333 });
    expect(parsePercentageToBps('100')).toEqual({ ok: true, bps: 10000 });
    expect(parsePercentageToBps('101')).toEqual({ ok: false });
  });
});

describe('Expense Splitting Engine', () => {
  it('splits equally with exact remainder distribution so sum matches original amount', () => {
    const res = calculateExpenseSplits(10000, 'equal', [
      { memberId: 'm-a', included: true, shareValue: 1 },
      { memberId: 'm-b', included: true, shareValue: 1 },
      { memberId: 'm-c', included: true, shareValue: 1 },
    ]);

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const total = res.splits.reduce((acc, s) => acc + s.owedMinor, 0);
    expect(total).toBe(10000);
    expect(res.splits.map((s) => s.owedMinor)).toEqual([3334, 3333, 3333]);
  });

  it('excludes selected members while splitting cleanly among remaining members', () => {
    const res = calculateExpenseSplits(10000, 'equal', [
      { memberId: 'm-a', included: true, shareValue: 1 },
      { memberId: 'm-b', included: false, shareValue: 0 },
      { memberId: 'm-c', included: true, shareValue: 1 },
    ]);

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.splits).toEqual([
      { memberId: 'm-a', owedMinor: 5000, shareValue: 1, included: true },
      { memberId: 'm-b', owedMinor: 0, shareValue: 0, included: false },
      { memberId: 'm-c', owedMinor: 5000, shareValue: 1, included: true },
    ]);
  });

  it('validates unequal and exact splits sum strictly to expense amount', () => {
    const mismatch = calculateExpenseSplits(5000, 'unequal', [
      { memberId: 'm-a', included: true, shareValue: 3000 },
      { memberId: 'm-b', included: true, shareValue: 1500 },
    ]);
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) {
      expect(mismatch.error.code).toBe('EXACT_SUM_MISMATCH');
      expect(mismatch.error.deltaMinor).toBe(500);
    }

    const exact = calculateExpenseSplits(5000, 'exact', [
      { memberId: 'm-a', included: true, shareValue: 3250 },
      { memberId: 'm-b', included: true, shareValue: 1750 },
    ]);
    expect(exact.ok).toBe(true);
  });

  it('splits by percentage using largest-remainder integer rounding', () => {
    const bad = calculateExpenseSplits(10000, 'percentage', [
      { memberId: 'm-a', included: true, shareValue: 5000 },
      { memberId: 'm-b', included: true, shareValue: 4000 },
    ]);
    expect(bad.ok).toBe(false);

    const good = calculateExpenseSplits(10001, 'percentage', [
      { memberId: 'm-a', included: true, shareValue: 3333 },
      { memberId: 'm-b', included: true, shareValue: 3333 },
      { memberId: 'm-c', included: true, shareValue: 3334 },
    ]);
    expect(good.ok).toBe(true);
    if (!good.ok) return;
    const sum = good.splits.reduce((acc, s) => acc + s.owedMinor, 0);
    expect(sum).toBe(10001);
  });

  it('splits by shares accurately with odd remainders', () => {
    const res = calculateExpenseSplits(10003, 'shares', [
      { memberId: 'm-a', included: true, shareValue: 2 },
      { memberId: 'm-b', included: true, shareValue: 1 },
      { memberId: 'm-c', included: true, shareValue: 1 },
    ]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.splits.reduce((acc, s) => acc + s.owedMinor, 0)).toBe(10003);
    // Exact shares: 2*10003/4 = 5001 r2, 1*10003/4 = 2500 r3, 1*10003/4 = 2500 r3 -> largest remainders go to m-b and m-c
    expect(res.splits.map((s) => s.owedMinor)).toEqual([5001, 2501, 2501]);
  });

  it('validates multiple payers sum equals total expense amount', () => {
    const bad = validateExpensePayers(10000, [
      { memberId: 'm-a', amountMinor: 4000 },
      { memberId: 'm-b', amountMinor: 5000 },
    ]);
    expect(bad.ok).toBe(false);

    const good = validateExpensePayers(10000, [
      { memberId: 'm-a', amountMinor: 3000 },
      { memberId: 'm-b', amountMinor: 7000 },
    ]);
    expect(good.ok).toBe(true);
    if (good.ok) {
      expect(good.primaryPaidByMemberId).toBe('m-b');
    }
  });
});

describe('Predefined Expense Descriptions & Group Modes', () => {
  it('auto-fills description for predefined categories and only requires custom text for Other', () => {
    expect(resolveExpenseDescription('hotel', '', 'en')).toEqual({
      ok: true,
      description: 'Hotel / Room Rent',
    });
    expect(resolveExpenseDescription('petrol', '   ', 'en')).toEqual({
      ok: true,
      description: 'Petrol / Fuel',
    });
    expect(resolveExpenseDescription('petrol', '', 'hi')).toEqual({
      ok: true,
      description: 'पेट्रोल / ईंधन',
    });
    expect(resolveExpenseDescription('hotel', 'Goa Resort Stay', 'en')).toEqual({
      ok: true,
      description: 'Goa Resort Stay',
    });

    const otherBlank = resolveExpenseDescription('other', '  ', 'en');
    expect(otherBlank.ok).toBe(false);
    expect(resolveExpenseDescription('other', 'Entry tickets', 'en')).toEqual({
      ok: true,
      description: 'Entry tickets',
    });
  });

  it('exposes Friends and Family as the two primary trip/group modes', () => {
    expect(PRIMARY_GROUP_TYPES).toEqual(['friends', 'family']);
  });

  it('supports Sharma Family (3) vs Verma Family (4) proportional headcount and veg/non-veg exact splits', () => {
    // Common buffet ₹2100 split by headcount (3 vs 4) -> ₹900 Sharma, ₹1200 Verma
    const byMembers = calculateExpenseSplits(210000, 'shares', [
      { memberId: 'sharma', included: true, shareValue: 3 },
      { memberId: 'verma', included: true, shareValue: 4 },
    ]);
    expect(byMembers.ok).toBe(true);
    if (byMembers.ok) {
      expect(byMembers.splits.map((s) => s.owedMinor)).toEqual([90000, 120000]);
    }

    // Single ₹700 bill where Sharma ate ₹200 Veg and Verma ate ₹500 Non-Veg
    const exactFood = calculateExpenseSplits(70000, 'exact', [
      { memberId: 'sharma', included: true, shareValue: 20000 },
      { memberId: 'verma', included: true, shareValue: 50000 },
    ]);
    expect(exactFood.ok).toBe(true);
    if (exactFood.ok) {
      expect(exactFood.splits.map((s) => s.owedMinor)).toEqual([20000, 50000]);
    }

    // Only 1 of 4 friends bought an item paid by another friend (3 excluded)
    const onlyOne = calculateExpenseSplits(50000, 'equal', [
      { memberId: 'amit', included: false, shareValue: 0 },
      { memberId: 'rohan', included: true, shareValue: 1 },
      { memberId: 'priya', included: false, shareValue: 0 },
      { memberId: 'neha', included: false, shareValue: 0 },
    ]);
    expect(onlyOne.ok).toBe(true);
    if (onlyOne.ok) {
      expect(onlyOne.splits.map((s) => s.owedMinor)).toEqual([0, 50000, 0, 0]);
    }
  });
});

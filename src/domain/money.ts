import type { CurrencyCode } from './types';

export interface CurrencyConfig {
  code: CurrencyCode;
  symbol: string;
  name: string;
  nameHi: string;
  decimals: 0 | 2;
  indianGrouping: boolean;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyConfig> = {
  INR: {
    code: 'INR',
    symbol: '₹',
    name: 'Indian Rupee',
    nameHi: 'भारतीय रुपया',
    decimals: 2,
    indianGrouping: true,
  },
  USD: {
    code: 'USD',
    symbol: '$',
    name: 'US Dollar',
    nameHi: 'अमेरिकी डॉलर',
    decimals: 2,
    indianGrouping: false,
  },
  EUR: {
    code: 'EUR',
    symbol: '€',
    name: 'Euro',
    nameHi: 'यूरो',
    decimals: 2,
    indianGrouping: false,
  },
  GBP: {
    code: 'GBP',
    symbol: '£',
    name: 'British Pound',
    nameHi: 'ब्रिटिश पाउंड',
    decimals: 2,
    indianGrouping: false,
  },
  AED: {
    code: 'AED',
    symbol: 'د.إ',
    name: 'UAE Dirham',
    nameHi: 'यूएई दिरहम',
    decimals: 2,
    indianGrouping: false,
  },
  SGD: {
    code: 'SGD',
    symbol: 'S$',
    name: 'Singapore Dollar',
    nameHi: 'सिंगापुर डॉलर',
    decimals: 2,
    indianGrouping: false,
  },
  JPY: {
    code: 'JPY',
    symbol: '¥',
    name: 'Japanese Yen',
    nameHi: 'जापानी येन',
    decimals: 0,
    indianGrouping: false,
  },
};

export const CURRENCY_LIST: CurrencyConfig[] = Object.values(CURRENCIES);

function formatIndianInteger(digits: string): string {
  if (digits.length <= 3) return digits;
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${groupedRest},${lastThree}`;
}

function formatWesternInteger(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export interface FormatMoneyOptions {
  showSign?: boolean;
  omitZeroDecimals?: boolean;
}

/**
 * Formats integer minor currency units into a human-readable string using
 * pure integer math (zero floating-point operations).
 */
export function formatMoney(
  amountMinor: number,
  currency: CurrencyCode = 'INR',
  options: FormatMoneyOptions = {},
): string {
  const safeMinor = Number.isFinite(amountMinor) ? Math.trunc(amountMinor) : 0;
  const cfg = CURRENCIES[currency] ?? CURRENCIES.INR;
  const isNegative = safeMinor < 0;
  const absMinor = Math.abs(safeMinor);

  const factor = cfg.decimals === 0 ? 1 : 100;
  const whole = Math.floor(absMinor / factor);
  const frac = absMinor % factor;

  const wholeDigits = String(whole);
  const groupedWhole = cfg.indianGrouping
    ? formatIndianInteger(wholeDigits)
    : formatWesternInteger(wholeDigits);

  let numberPart = groupedWhole;
  if (cfg.decimals === 2) {
    if (!(options.omitZeroDecimals && frac === 0)) {
      numberPart = `${groupedWhole}.${String(frac).padStart(2, '0')}`;
    }
  }

  const signPrefix = isNegative ? '-' : options.showSign && safeMinor > 0 ? '+' : '';
  return `${signPrefix}${cfg.symbol}${numberPart}`;
}

/**
 * Converts integer minor units into a plain editable decimal string (no grouping commas).
 */
export function minorToInputString(amountMinor: number, currency: CurrencyCode = 'INR'): string {
  const cfg = CURRENCIES[currency] ?? CURRENCIES.INR;
  const absMinor = Math.abs(Math.trunc(amountMinor));
  if (cfg.decimals === 0) {
    return String(absMinor);
  }
  const whole = Math.floor(absMinor / 100);
  const frac = absMinor % 100;
  if (frac === 0) {
    return String(whole);
  }
  return `${whole}.${String(frac).padStart(2, '0')}`;
}

export type ParseMoneyResult =
  | { ok: true; amountMinor: number }
  | { ok: false; error: 'empty' | 'invalid_format' | 'too_many_decimals' | 'too_large' };

/**
 * Parses a decimal currency string (e.g. "1,250.50" or "99.99") into exact integer
 * minor units without ever passing through IEEE-754 floating-point multiplication.
 */
export function parseMoneyToMinor(
  rawInput: string,
  currency: CurrencyCode = 'INR',
): ParseMoneyResult {
  const cfg = CURRENCIES[currency] ?? CURRENCIES.INR;
  const cleaned = rawInput.trim().replace(/[₹$€£¥,\s]/g, '').replace(/^د\.إ/, '');

  if (!cleaned) {
    return { ok: false, error: 'empty' };
  }

  if (!/^\d+(\.\d+)?$/.test(cleaned)) {
    return { ok: false, error: 'invalid_format' };
  }

  const [wholeStr, fracStr = ''] = cleaned.split('.');
  if (fracStr.length > cfg.decimals) {
    return { ok: false, error: 'too_many_decimals' };
  }

  const paddedFrac = cfg.decimals === 0 ? '' : fracStr.padEnd(cfg.decimals, '0');
  const combined = BigInt(`${wholeStr}${paddedFrac}`);

  if (combined > BigInt(Number.MAX_SAFE_INTEGER)) {
    return { ok: false, error: 'too_large' };
  }

  return { ok: true, amountMinor: Number(combined) };
}

/**
 * Parses percentage text (e.g. "33.33") into exact integer basis points (100.00% = 10000 bps)
 * without floating-point rounding drift.
 */
export function parsePercentageToBps(rawInput: string): { ok: true; bps: number } | { ok: false } {
  const cleaned = rawInput.trim().replace(/[%\s]/g, '');
  if (!cleaned) {
    return { ok: true, bps: 0 };
  }
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return { ok: false };
  }
  const [wholeStr, fracStr = ''] = cleaned.split('.');
  const bps = Number(wholeStr) * 100 + Number(fracStr.padEnd(2, '0'));
  if (!Number.isSafeInteger(bps) || bps < 0 || bps > 10000) {
    return { ok: false };
  }
  return { ok: true, bps };
}

export function bpsToPercentInput(bps: number): string {
  const safe = Math.max(0, Math.trunc(bps));
  const whole = Math.floor(safe / 100);
  const frac = safe % 100;
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, '0')}`;
}

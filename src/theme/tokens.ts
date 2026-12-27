import { Platform } from 'react-native';

export interface AppPalette {
  mode: 'light' | 'dark';
  primary: string;
  primaryDark: string;
  primaryBright: string;
  primarySoft: string;
  primaryText: string;
  gradientStart: string;
  gradientMid: string;
  gradientEnd: string;
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  borderStrong: string;
  positive: string;
  positiveSoft: string;
  negative: string;
  negativeSoft: string;
  warning: string;
  warningSoft: string;
  info: string;
  infoSoft: string;
  shadowColor: string;
}

export const LightPalette: AppPalette = {
  mode: 'light',
  primary: '#059669',
  primaryDark: '#047857',
  primaryBright: '#10B981',
  primarySoft: '#E6F9F1',
  primaryText: '#FFFFFF',
  gradientStart: '#065F46',
  gradientMid: '#059669',
  gradientEnd: '#0D9488',
  background: '#F3F6F4',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceMuted: '#EEF3F0',
  text: '#0C1814',
  textSecondary: '#44554E',
  textMuted: '#6C7D76',
  border: '#E4ECE8',
  borderStrong: '#C8D6CE',
  positive: '#059669',
  positiveSoft: '#DCFCE7',
  negative: '#E11D48',
  negativeSoft: '#FFE4E6',
  warning: '#D97706',
  warningSoft: '#FEF3C7',
  info: '#0284C7',
  infoSoft: '#E0F2FE',
  shadowColor: '#063729',
};

export const DarkPalette: AppPalette = {
  mode: 'dark',
  primary: '#10B981',
  primaryDark: '#059669',
  primaryBright: '#34D399',
  primarySoft: '#064E3B',
  primaryText: '#032219',
  gradientStart: '#064E3B',
  gradientMid: '#047857',
  gradientEnd: '#0F766E',
  background: '#090E0C',
  surface: '#111A16',
  surfaceElevated: '#16231E',
  surfaceMuted: '#1A2822',
  text: '#F2FBF7',
  textSecondary: '#BDD1C8',
  textMuted: '#88A096',
  border: '#1F2F28',
  borderStrong: '#2D443B',
  positive: '#34D399',
  positiveSoft: '#064E3B',
  negative: '#FB7185',
  negativeSoft: '#4C0519',
  warning: '#FBBF24',
  warningSoft: '#451A03',
  info: '#38BDF8',
  infoSoft: '#0C4A6E',
  shadowColor: '#000000',
};

export const AppSpacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const AppRadius = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 26,
  full: 999,
} as const;

export const AppFonts = {
  sans: Platform.select({
    ios: 'System',
    android: 'sans-serif',
    web: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    default: 'System',
  }),
  mono: Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    web: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    default: 'monospace',
  }),
};

const AVATAR_SWATCHES = [
  { bgLight: '#DCFCE7', fgLight: '#047857', bgDark: '#064E3B', fgDark: '#6EE7B7' },
  { bgLight: '#DBEAFE', fgLight: '#1D4ED8', bgDark: '#172554', fgDark: '#93C5FD' },
  { bgLight: '#FEF3C7', fgLight: '#B45309', bgDark: '#451A03', fgDark: '#FCD34D' },
  { bgLight: '#FCE7F3', fgLight: '#BE185D', bgDark: '#500724', fgDark: '#F9A8D4' },
  { bgLight: '#EDE9FE', fgLight: '#6D28D9', bgDark: '#2E1065', fgDark: '#C4B5FD' },
  { bgLight: '#CFFAFE', fgLight: '#0E7490', bgDark: '#083344', fgDark: '#67E8F9' },
];

export function getAvatarSwatch(name: string, mode: 'light' | 'dark') {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  const swatch = AVATAR_SWATCHES[hash % AVATAR_SWATCHES.length];
  return mode === 'dark'
    ? { bg: swatch.bgDark, fg: swatch.fgDark }
    : { bg: swatch.bgLight, fg: swatch.fgLight };
}

export function cardShadow(palette: AppPalette) {
  return Platform.select({
    ios: {
      shadowColor: palette.shadowColor,
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: palette.mode === 'light' ? 0.06 : 0.28,
      shadowRadius: 16,
    },
    android: {
      elevation: palette.mode === 'light' ? 2 : 5,
    },
    web: {
      boxShadow:
        palette.mode === 'light'
          ? '0 4px 18px rgba(6, 55, 41, 0.06)'
          : '0 6px 22px rgba(0, 0, 0, 0.36)',
    },
    default: {},
  });
}

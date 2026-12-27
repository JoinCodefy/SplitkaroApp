import { Platform } from 'react-native';

export interface AppPalette {
  mode: 'light' | 'dark';
  primary: string;
  primaryDark: string;
  primarySoft: string;
  primaryText: string;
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
  primarySoft: '#ECFDF5',
  primaryText: '#FFFFFF',
  background: '#F6F8F7',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceMuted: '#EFF3F1',
  text: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',
  positive: '#059669',
  positiveSoft: '#D1FAE5',
  negative: '#DC2626',
  negativeSoft: '#FEE2E2',
  warning: '#D97706',
  warningSoft: '#FEF3C7',
  info: '#0284C7',
  infoSoft: '#E0F2FE',
  shadowColor: '#0F172A',
};

export const DarkPalette: AppPalette = {
  mode: 'dark',
  primary: '#10B981',
  primaryDark: '#059669',
  primarySoft: '#064E3B',
  primaryText: '#052E16',
  background: '#0A0F0D',
  surface: '#111916',
  surfaceElevated: '#17221E',
  surfaceMuted: '#1B2722',
  text: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  border: '#22312B',
  borderStrong: '#33483F',
  positive: '#34D399',
  positiveSoft: '#064E3B',
  negative: '#F87171',
  negativeSoft: '#450A0A',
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
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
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

export function cardShadow(palette: AppPalette) {
  return Platform.select({
    ios: {
      shadowColor: palette.shadowColor,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: palette.mode === 'light' ? 0.06 : 0.25,
      shadowRadius: 12,
    },
    android: {
      elevation: palette.mode === 'light' ? 2 : 4,
    },
    web: {
      boxShadow:
        palette.mode === 'light'
          ? '0 2px 10px rgba(15, 23, 42, 0.05)'
          : '0 4px 16px rgba(0, 0, 0, 0.35)',
    },
    default: {},
  });
}

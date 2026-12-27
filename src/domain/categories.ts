import type { ExpenseCategory, GroupType } from './types';

export interface CategoryMeta {
  id: ExpenseCategory;
  icon: string;
  color: string;
  bgLight: string;
  bgDark: string;
}

export const EXPENSE_CATEGORY_META: Record<ExpenseCategory, CategoryMeta> = {
  food: {
    id: 'food',
    icon: 'restaurant-outline',
    color: '#D97706',
    bgLight: '#FEF3C7',
    bgDark: '#451A03',
  },
  hotel: {
    id: 'hotel',
    icon: 'bed-outline',
    color: '#2563EB',
    bgLight: '#DBEAFE',
    bgDark: '#172554',
  },
  transport: {
    id: 'transport',
    icon: 'car-outline',
    color: '#0891B2',
    bgLight: '#CFFAFE',
    bgDark: '#083344',
  },
  petrol: {
    id: 'petrol',
    icon: 'speedometer-outline',
    color: '#DC2626',
    bgLight: '#FEE2E2',
    bgDark: '#450A0A',
  },
  shopping: {
    id: 'shopping',
    icon: 'bag-handle-outline',
    color: '#9333EA',
    bgLight: '#F3E8FF',
    bgDark: '#3B0764',
  },
  entertainment: {
    id: 'entertainment',
    icon: 'film-outline',
    color: '#DB2777',
    bgLight: '#FCE7F3',
    bgDark: '#500724',
  },
  groceries: {
    id: 'groceries',
    icon: 'cart-outline',
    color: '#059669',
    bgLight: '#D1FAE5',
    bgDark: '#022C22',
  },
  bills: {
    id: 'bills',
    icon: 'receipt-outline',
    color: '#4F46E5',
    bgLight: '#E0E7FF',
    bgDark: '#1E1B4B',
  },
  other: {
    id: 'other',
    icon: 'apps-outline',
    color: '#64748B',
    bgLight: '#F1F5F9',
    bgDark: '#1E293B',
  },
};

export interface GroupTypeMeta {
  id: GroupType;
  icon: string;
  color: string;
  bgLight: string;
  bgDark: string;
}

export const GROUP_TYPE_META: Record<GroupType, GroupTypeMeta> = {
  friends: {
    id: 'friends',
    icon: 'people-outline',
    color: '#059669',
    bgLight: '#DCFCE7',
    bgDark: '#064E3B',
  },
  family: {
    id: 'family',
    icon: 'heart-circle-outline',
    color: '#D97706',
    bgLight: '#FEF3C7',
    bgDark: '#451A03',
  },
  trip: {
    id: 'trip',
    icon: 'airplane-outline',
    color: '#0284C7',
    bgLight: '#E0F2FE',
    bgDark: '#0C4A6E',
  },
  couple: {
    id: 'couple',
    icon: 'heart-outline',
    color: '#E11D48',
    bgLight: '#FFE4E6',
    bgDark: '#4C0519',
  },
  home: {
    id: 'home',
    icon: 'home-outline',
    color: '#7C3AED',
    bgLight: '#EDE9FE',
    bgDark: '#2E1065',
  },
  other: {
    id: 'other',
    icon: 'sparkles-outline',
    color: '#475569',
    bgLight: '#F1F5F9',
    bgDark: '#1E293B',
  },
};

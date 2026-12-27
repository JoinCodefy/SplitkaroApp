import type { ExpenseCategory, GroupType, LanguageCode } from './types';

export interface CategoryMeta {
  id: ExpenseCategory;
  icon: string;
  color: string;
  bgLight: string;
  bgDark: string;
  defaultTitleEn: string;
  defaultTitleHi: string;
}

export const EXPENSE_CATEGORY_META: Record<ExpenseCategory, CategoryMeta> = {
  hotel: {
    id: 'hotel',
    icon: 'bed-outline',
    color: '#2563EB',
    bgLight: '#DBEAFE',
    bgDark: '#172554',
    defaultTitleEn: 'Hotel / Room Rent',
    defaultTitleHi: 'होटल / कमरा किराया',
  },
  petrol: {
    id: 'petrol',
    icon: 'speedometer-outline',
    color: '#DC2626',
    bgLight: '#FEE2E2',
    bgDark: '#450A0A',
    defaultTitleEn: 'Petrol / Fuel',
    defaultTitleHi: 'पेट्रोल / ईंधन',
  },
  food: {
    id: 'food',
    icon: 'restaurant-outline',
    color: '#D97706',
    bgLight: '#FEF3C7',
    bgDark: '#451A03',
    defaultTitleEn: 'Food & Meals',
    defaultTitleHi: 'खाना-पीना',
  },
  transport: {
    id: 'transport',
    icon: 'car-outline',
    color: '#0891B2',
    bgLight: '#CFFAFE',
    bgDark: '#083344',
    defaultTitleEn: 'Transport / Cab',
    defaultTitleHi: 'यात्रा / कैब',
  },
  groceries: {
    id: 'groceries',
    icon: 'cart-outline',
    color: '#059669',
    bgLight: '#D1FAE5',
    bgDark: '#022C22',
    defaultTitleEn: 'Groceries',
    defaultTitleHi: 'किराना / राशन',
  },
  shopping: {
    id: 'shopping',
    icon: 'bag-handle-outline',
    color: '#9333EA',
    bgLight: '#F3E8FF',
    bgDark: '#3B0764',
    defaultTitleEn: 'Shopping',
    defaultTitleHi: 'शॉपिंग',
  },
  entertainment: {
    id: 'entertainment',
    icon: 'film-outline',
    color: '#DB2777',
    bgLight: '#FCE7F3',
    bgDark: '#500724',
    defaultTitleEn: 'Tickets & Fun',
    defaultTitleHi: 'टिकट व मनोरंजन',
  },
  bills: {
    id: 'bills',
    icon: 'receipt-outline',
    color: '#4F46E5',
    bgLight: '#E0E7FF',
    bgDark: '#1E1B4B',
    defaultTitleEn: 'Bills & Utilities',
    defaultTitleHi: 'बिल',
  },
  other: {
    id: 'other',
    icon: 'apps-outline',
    color: '#64748B',
    bgLight: '#F1F5F9',
    bgDark: '#1E293B',
    defaultTitleEn: 'Other',
    defaultTitleHi: 'अन्य',
  },
};

export const ORDERED_EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'hotel',
  'petrol',
  'food',
  'transport',
  'groceries',
  'shopping',
  'entertainment',
  'bills',
  'other',
];

/**
 * Primary group modes presented to users when planning a trip or shared expenses.
 * Database schema preserves legacy types ('trip', 'couple', 'home', 'other') for backwards compatibility.
 */
export const PRIMARY_GROUP_TYPES: ('friends' | 'family')[] = ['friends', 'family'];

/**
 * Resolves the expense description:
 * - For predefined categories (hotel, petrol, food, transport, etc.), description is optional;
 *   if left empty, automatically uses the predefined category title.
 * - For 'other', a custom non-empty description is required.
 */
export function resolveExpenseDescription(
  category: ExpenseCategory,
  rawDescription: string,
  language: LanguageCode = 'en',
): { ok: true; description: string } | { ok: false; error: string } {
  const trimmed = rawDescription.trim();
  if (trimmed.length > 0) {
    return { ok: true, description: trimmed };
  }
  if (category === 'other') {
    return {
      ok: false,
      error:
        language === 'hi'
          ? '"अन्य" श्रेणी के लिए विवरण लिखना आवश्यक है।'
          : 'Please enter a short description for "Other" expenses.',
    };
  }
  const meta = EXPENSE_CATEGORY_META[category];
  return {
    ok: true,
    description: language === 'hi' ? meta.defaultTitleHi : meta.defaultTitleEn,
  };
}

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
    icon: 'home-outline',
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

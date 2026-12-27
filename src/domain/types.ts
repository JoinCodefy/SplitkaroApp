export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP' | 'AED' | 'SGD' | 'JPY';

export type GroupType = 'friends' | 'family' | 'trip' | 'couple' | 'home' | 'other';

export type ExpenseCategory =
  | 'food'
  | 'hotel'
  | 'transport'
  | 'petrol'
  | 'shopping'
  | 'entertainment'
  | 'groceries'
  | 'bills'
  | 'other';

export type SplitMethod = 'equal' | 'unequal' | 'percentage' | 'shares' | 'exact';

export type MemberRole = 'owner' | 'admin' | 'member';
export type MemberStatus = 'active' | 'removed';

export type OutboxOperation =
  | 'create_group'
  | 'update_group'
  | 'rotate_invite'
  | 'revoke_invites'
  | 'upsert_member'
  | 'upsert_expense'
  | 'upsert_settlement';

export type OutboxStatus = 'pending' | 'in_flight' | 'failed' | 'conflict';

export type SyncEntityType = 'group' | 'invite' | 'member' | 'expense' | 'settlement';

export type LanguageCode = 'en' | 'hi';
export type ThemePreference = 'system' | 'light' | 'dark';

export interface GroupRecord {
  id: string;
  name: string;
  type: GroupType;
  currency: CurrencyCode;
  ownerUserId: string;
  allowMemberEditAll: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface GroupInviteRecord {
  id: string;
  groupId: string;
  tokenHash: string;
  /** Raw token stored only on the creator's local device so QR/link can be shared */
  rawTokenLocal: string | null;
  codeHint: string;
  createdByUserId: string;
  expiresAt: string;
  revokedAt: string | null;
  maxUses: number;
  useCount: number;
  createdAt: string;
}

export interface GroupMemberRecord {
  id: string;
  groupId: string;
  userId: string | null;
  displayName: string;
  memberCount: number;
  role: MemberRole;
  status: MemberStatus;
  revision: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ExpenseRecord {
  id: string;
  groupId: string;
  description: string;
  amountMinor: number;
  currency: CurrencyCode;
  paidByMemberId: string;
  createdByUserId: string;
  category: ExpenseCategory;
  expenseDate: string; // YYYY-MM-DD
  notes: string;
  receiptRef: string | null;
  splitMethod: SplitMethod;
  revision: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ExpensePayerRecord {
  id: string;
  expenseId: string;
  groupId: string;
  memberId: string;
  amountMinor: number;
}

export interface ExpenseSplitRecord {
  id: string;
  expenseId: string;
  groupId: string;
  memberId: string;
  owedMinor: number;
  /**
   * Method-specific integer input:
   * - equal: 1 or 0
   * - exact/unequal: minor units
   * - percentage: basis points (100.00% = 10000)
   * - shares: integer share count
   */
  shareValue: number;
  included: boolean;
}

export interface ExpenseBundle {
  expense: ExpenseRecord;
  payers: ExpensePayerRecord[];
  splits: ExpenseSplitRecord[];
}

export interface SettlementRecord {
  id: string;
  groupId: string;
  fromMemberId: string;
  toMemberId: string;
  amountMinor: number;
  currency: CurrencyCode;
  settledAt: string;
  notes: string;
  createdByUserId: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ActivityLogRecord {
  id: string;
  groupId: string;
  actorUserId: string;
  actorMemberId: string | null;
  action: string;
  entityType: SyncEntityType;
  entityId: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface SyncOutboxRecord {
  mutationId: string;
  entityType: SyncEntityType;
  entityId: string;
  groupId: string;
  operation: OutboxOperation;
  payloadJson: string;
  expectedRevision: number;
  status: OutboxStatus;
  retryCount: number;
  nextRetryAt: string;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SyncMetadataRecord {
  key: string;
  value: string;
  updatedAt: string;
}

export interface AppPreferences {
  displayName: string;
  language: LanguageCode;
  theme: ThemePreference;
  deviceId: string;
}

export interface GuestIdentity {
  userId: string;
  isAnonymous: boolean;
  email: string | null;
  createdAt: string;
}

export interface GroupSnapshot {
  group: GroupRecord;
  members: GroupMemberRecord[];
  expenses: ExpenseBundle[];
  settlements: SettlementRecord[];
  invites: GroupInviteRecord[];
  activityLogs: ActivityLogRecord[];
}

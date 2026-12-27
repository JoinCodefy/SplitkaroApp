import { z } from 'zod';

export const CURRENCY_CODES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'JPY'] as const;
export const GROUP_TYPES = ['friends', 'family', 'trip', 'couple', 'home', 'other'] as const;
export const EXPENSE_CATEGORIES = [
  'food',
  'hotel',
  'transport',
  'petrol',
  'shopping',
  'entertainment',
  'groceries',
  'bills',
  'other',
] as const;
export const SPLIT_METHODS = ['equal', 'unequal', 'percentage', 'shares', 'exact'] as const;

export const BACKUP_SCHEMA_VERSION = 1 as const;

export const GroupSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  type: z.enum(GROUP_TYPES),
  currency: z.enum(CURRENCY_CODES),
  ownerUserId: z.string().uuid(),
  allowMemberEditAll: z.boolean(),
  revision: z.number().int().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable(),
});

export const GroupMemberSchema = z.object({
  id: z.string().uuid(),
  groupId: z.string().uuid(),
  userId: z.string().uuid().nullable(),
  displayName: z.string().trim().min(1).max(60),
  memberCount: z.number().int().min(1).max(50).optional().default(1),
  role: z.enum(['owner', 'admin', 'member']),
  status: z.enum(['active', 'removed']),
  revision: z.number().int().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable(),
});

export const ExpenseRecordSchema = z.object({
  id: z.string().uuid(),
  groupId: z.string().uuid(),
  description: z.string().trim().min(1).max(160),
  amountMinor: z.number().int().positive(),
  currency: z.enum(CURRENCY_CODES),
  paidByMemberId: z.string().uuid(),
  createdByUserId: z.string().uuid(),
  category: z.enum(EXPENSE_CATEGORIES),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().max(1000),
  receiptRef: z.string().max(500).nullable(),
  splitMethod: z.enum(SPLIT_METHODS),
  revision: z.number().int().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable(),
});

export const ExpensePayerSchema = z.object({
  id: z.string().uuid(),
  expenseId: z.string().uuid(),
  groupId: z.string().uuid(),
  memberId: z.string().uuid(),
  amountMinor: z.number().int().positive(),
});

export const ExpenseSplitSchema = z.object({
  id: z.string().uuid(),
  expenseId: z.string().uuid(),
  groupId: z.string().uuid(),
  memberId: z.string().uuid(),
  owedMinor: z.number().int().nonnegative(),
  shareValue: z.number().int().nonnegative(),
  included: z.boolean(),
});

export const ExpenseBundleSchema = z.object({
  expense: ExpenseRecordSchema,
  payers: z.array(ExpensePayerSchema).min(1),
  splits: z.array(ExpenseSplitSchema).min(1),
});

export const SettlementSchema = z.object({
  id: z.string().uuid(),
  groupId: z.string().uuid(),
  fromMemberId: z.string().uuid(),
  toMemberId: z.string().uuid(),
  amountMinor: z.number().int().positive(),
  currency: z.enum(CURRENCY_CODES),
  settledAt: z.string(),
  notes: z.string().max(500),
  createdByUserId: z.string().uuid(),
  revision: z.number().int().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable(),
});

export const ActivityLogSchema = z.object({
  id: z.string().uuid(),
  groupId: z.string().uuid(),
  actorUserId: z.string().uuid(),
  actorMemberId: z.string().uuid().nullable(),
  action: z.string().min(1).max(80),
  entityType: z.enum(['group', 'member', 'invite', 'expense', 'settlement']),
  entityId: z.string().uuid(),
  payload: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
});

export const GroupInviteBackupSchema = z.object({
  id: z.string().uuid(),
  groupId: z.string().uuid(),
  tokenHash: z.string().min(64).max(64),
  rawTokenLocal: z.string().nullable(),
  codeHint: z.string().min(4).max(16),
  createdByUserId: z.string().uuid(),
  expiresAt: z.string(),
  revokedAt: z.string().nullable(),
  maxUses: z.number().int().positive(),
  useCount: z.number().int().nonnegative(),
  createdAt: z.string(),
});

export const BackupDocumentSchema = z.object({
  schemaVersion: z.literal(BACKUP_SCHEMA_VERSION),
  app: z.literal('SplitKaro'),
  exportedAt: z.string(),
  checksumSha256: z.string().regex(/^[a-f0-9]{64}$/),
  data: z.object({
    groups: z.array(GroupSchema),
    members: z.array(GroupMemberSchema),
    expenses: z.array(ExpenseBundleSchema),
    settlements: z.array(SettlementSchema),
    activityLogs: z.array(ActivityLogSchema),
    invites: z.array(GroupInviteBackupSchema).optional().default([]),
  }),
});

export type BackupDocument = z.infer<typeof BackupDocumentSchema>;

export const CreateGroupFormSchema = z.object({
  name: z.string().trim().min(1, 'Group name is required').max(80),
  type: z.enum(GROUP_TYPES),
  currency: z.enum(CURRENCY_CODES),
  allowMemberEditAll: z.boolean().default(true),
});

export const ExpenseFormSchema = z.object({
  description: z.string().trim().min(1, 'Description is required').max(160),
  category: z.enum(EXPENSE_CATEGORIES),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
  notes: z.string().max(1000).default(''),
  receiptRef: z.string().max(500).nullable().default(null),
  splitMethod: z.enum(SPLIT_METHODS),
});

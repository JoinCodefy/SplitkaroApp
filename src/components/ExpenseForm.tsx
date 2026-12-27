import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Avatar,
  Badge,
  Button,
  Card,
  InputField,
  ScalePressable,
  SegmentedControl,
  useResponsiveLayout,
} from '@/components/ui/Primitives';
import {
  EXPENSE_CATEGORY_META,
  ORDERED_EXPENSE_CATEGORIES,
  resolveExpenseDescription,
} from '@/domain/categories';
import {
  bpsToPercentInput,
  CURRENCIES,
  formatMoney,
  minorToInputString,
  parseMoneyToMinor,
  parsePercentageToBps,
} from '@/domain/money';
import { calculateExpenseSplits, validateExpensePayers } from '@/domain/splitting';
import type {
  CurrencyCode,
  ExpenseBundle,
  ExpenseCategory,
  GroupMemberRecord,
  GroupType,
  SplitMethod,
} from '@/domain/types';
import { ExpenseFormSchema } from '@/domain/validation';
import { useApp } from '@/state/AppContext';
import { AppRadius, AppSpacing } from '@/theme/tokens';
import { generateUuid } from '@/utils/crypto';
import { triggerHaptic } from '@/utils/haptics';

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function yesterdayIsoDate(): string {
  return new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
}

interface ExpenseFormProps {
  groupId: string;
  groupType?: GroupType;
  currency: CurrencyCode;
  members: GroupMemberRecord[];
  defaultPayerMemberId: string;
  initialBundle?: ExpenseBundle;
  submitting: boolean;
  onSubmit: (bundle: ExpenseBundle) => Promise<void>;
}

const FAMILY_SPLIT_METHODS: SplitMethod[] = ['equal', 'shares', 'exact', 'percentage'];
const FRIENDS_SPLIT_METHODS: SplitMethod[] = ['equal', 'exact', 'shares', 'percentage'];

export function ExpenseForm({
  groupId,
  groupType = 'friends',
  currency,
  members,
  defaultPayerMemberId,
  initialBundle,
  submitting,
  onSubmit,
}: ExpenseFormProps) {
  const { palette, t, preferences, identity, showToast } = useApp();
  const { isTiny } = useResponsiveLayout();
  const currencyCfg = CURRENCIES[currency];
  const isFamilyGroup = groupType === 'family';

  const [description, setDescription] = useState(initialBundle?.expense.description ?? '');
  const [amountInput, setAmountInput] = useState(
    initialBundle ? minorToInputString(initialBundle.expense.amountMinor, currency) : '',
  );
  const [category, setCategory] = useState<ExpenseCategory>(
    initialBundle?.expense.category ?? 'hotel',
  );
  const [expenseDate, setExpenseDate] = useState(
    initialBundle?.expense.expenseDate ?? todayIsoDate(),
  );
  const [notes, setNotes] = useState(initialBundle?.expense.notes ?? '');
  const [receiptRef, setReceiptRef] = useState(initialBundle?.expense.receiptRef ?? '');
  const [showExtras, setShowExtras] = useState(
    Boolean(initialBundle?.expense.notes || initialBundle?.expense.receiptRef),
  );

  const [multiPayer, setMultiPayer] = useState((initialBundle?.payers.length ?? 0) > 1);
  const [singlePayerId, setSinglePayerId] = useState(
    initialBundle?.expense.paidByMemberId ?? defaultPayerMemberId,
  );
  const [multiPayerInputs, setMultiPayerInputs] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const m of members) {
      const existing = initialBundle?.payers.find((p) => p.memberId === m.id);
      map[m.id] = existing ? minorToInputString(existing.amountMinor, currency) : '';
    }
    return map;
  });

  const [splitMethod, setSplitMethod] = useState<SplitMethod>(() => {
    const m = initialBundle?.expense.splitMethod;
    return m === 'unequal' ? 'exact' : m ?? 'equal';
  });

  const [includedMap, setIncludedMap] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    for (const m of members) {
      const existing = initialBundle?.splits.find((s) => s.memberId === m.id);
      map[m.id] = existing ? existing.included : true;
    }
    return map;
  });

  const [shareInputMap, setShareInputMap] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const m of members) {
      const existing = initialBundle?.splits.find((s) => s.memberId === m.id);
      if (!existing) {
        map[m.id] = initialBundle ? '0' : '1';
      } else if (
        initialBundle?.expense.splitMethod === 'exact' ||
        initialBundle?.expense.splitMethod === 'unequal'
      ) {
        map[m.id] = minorToInputString(existing.owedMinor, currency);
      } else if (initialBundle?.expense.splitMethod === 'percentage') {
        map[m.id] = bpsToPercentInput(existing.shareValue);
      } else if (initialBundle?.expense.splitMethod === 'shares') {
        map[m.id] = String(existing.shareValue);
      } else {
        map[m.id] = '1';
      }
    }
    return map;
  });

  const [formError, setFormError] = useState<string | null>(null);

  const parsedAmount = useMemo(
    () => parseMoneyToMinor(amountInput, currency),
    [amountInput, currency],
  );
  const amountMinor = parsedAmount.ok ? parsedAmount.amountMinor : 0;

  const addQuickAmountMinor = (deltaMinor: number) => {
    triggerHaptic('selection');
    const nextMinor = Math.max(0, amountMinor + deltaMinor);
    setAmountInput(nextMinor === 0 ? '' : minorToInputString(nextMinor, currency));
  };

  const participantInputs = useMemo(() => {
    return members.map((m) => {
      const included = includedMap[m.id] ?? true;
      const raw = shareInputMap[m.id] ?? '';
      let shareValue = 0;

      if (!included) {
        shareValue = 0;
      } else if (splitMethod === 'equal') {
        shareValue = 1;
      } else if (splitMethod === 'exact' || splitMethod === 'unequal') {
        const res = parseMoneyToMinor(raw || '0', currency);
        shareValue = res.ok ? res.amountMinor : -1;
      } else if (splitMethod === 'percentage') {
        const res = parsePercentageToBps(raw || '0');
        shareValue = res.ok ? res.bps : -1;
      } else if (splitMethod === 'shares') {
        const cleaned = raw.trim();
        if (!cleaned) {
          shareValue = 0;
        } else if (/^\d+$/.test(cleaned)) {
          shareValue = Number.parseInt(cleaned, 10);
        } else {
          shareValue = -1;
        }
      }

      return {
        memberId: m.id,
        included,
        shareValue,
      };
    });
  }, [currency, includedMap, members, shareInputMap, splitMethod]);

  const splitPreview = useMemo(() => {
    if (amountMinor <= 0) return null;
    return calculateExpenseSplits(amountMinor, splitMethod, participantInputs);
  }, [amountMinor, participantInputs, splitMethod]);

  const payerValidation = useMemo(() => {
    if (amountMinor <= 0) return null;
    if (!multiPayer) {
      return validateExpensePayers(amountMinor, [{ memberId: singlePayerId, amountMinor }]);
    }
    const list = members.map((m) => {
      const res = parseMoneyToMinor(multiPayerInputs[m.id] || '0', currency);
      return { memberId: m.id, amountMinor: res.ok ? res.amountMinor : 0 };
    });
    return validateExpensePayers(amountMinor, list);
  }, [amountMinor, currency, members, multiPayer, multiPayerInputs, singlePayerId]);

  const handleMethodChange = (nextMethod: SplitMethod) => {
    setSplitMethod(nextMethod);
    if (nextMethod === 'shares') {
      const next: Record<string, string> = {};
      for (const m of members) {
        const defaultShares = isFamilyGroup ? Math.max(1, m.memberCount || 1) : 1;
        next[m.id] = includedMap[m.id] ? String(defaultShares) : '0';
      }
      setShareInputMap(next);
    } else if (nextMethod === 'percentage') {
      const activeIds = members.filter((m) => includedMap[m.id]).map((m) => m.id);
      const count = activeIds.length;
      const next: Record<string, string> = {};
      if (count > 0) {
        const base = Math.floor(10000 / count);
        let rem = 10000 - base * count;
        for (const m of members) {
          if (!includedMap[m.id]) {
            next[m.id] = '0';
          } else {
            const bps = base + (rem > 0 ? 1 : 0);
            if (rem > 0) rem -= 1;
            next[m.id] = bpsToPercentInput(bps);
          }
        }
      }
      setShareInputMap(next);
    } else if (nextMethod === 'exact' || nextMethod === 'unequal') {
      const next: Record<string, string> = {};
      if (splitPreview?.ok) {
        for (const s of splitPreview.splits) {
          next[s.memberId] = minorToInputString(s.owedMinor, currency);
        }
      } else {
        for (const m of members) next[m.id] = '0';
      }
      setShareInputMap(next);
    }
  };

  const handlePickReceipt = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['image/*', 'application/pdf'],
        copyToCacheDirectory: false,
      });
      if (!res.canceled && res.assets[0]) {
        const asset = res.assets[0];
        setReceiptRef(asset.name ? `${asset.name} (${asset.uri})` : asset.uri);
      }
    } catch {
      // User can also type reference manually
    }
  };

  const handleSave = async () => {
    setFormError(null);

    if (!parsedAmount.ok || parsedAmount.amountMinor <= 0) {
      setFormError('Enter a valid positive amount.');
      return;
    }

    const resolvedDesc = resolveExpenseDescription(
      category,
      description,
      preferences.language,
    );
    if (!resolvedDesc.ok) {
      setFormError(resolvedDesc.error);
      return;
    }

    const validatedMeta = ExpenseFormSchema.safeParse({
      description: resolvedDesc.description,
      category,
      expenseDate,
      notes,
      receiptRef: receiptRef.trim() ? receiptRef.trim() : null,
      splitMethod,
    });

    if (!validatedMeta.success) {
      setFormError(validatedMeta.error.issues[0]?.message ?? 'Invalid expense details.');
      return;
    }

    if (!payerValidation || !payerValidation.ok) {
      setFormError(payerValidation?.error ?? 'Invalid payer selection.');
      return;
    }

    if (!splitPreview || !splitPreview.ok) {
      setFormError(splitPreview?.error.message ?? 'Invalid split amounts.');
      return;
    }

    const expenseId = initialBundle?.expense.id ?? generateUuid();
    const now = new Date().toISOString();

    const bundle: ExpenseBundle = {
      expense: {
        id: expenseId,
        groupId,
        description: validatedMeta.data.description,
        amountMinor,
        currency,
        paidByMemberId: payerValidation.primaryPaidByMemberId,
        createdByUserId: initialBundle?.expense.createdByUserId ?? identity?.userId ?? generateUuid(),
        category: validatedMeta.data.category,
        expenseDate: validatedMeta.data.expenseDate,
        notes: validatedMeta.data.notes,
        receiptRef: validatedMeta.data.receiptRef,
        splitMethod: validatedMeta.data.splitMethod,
        revision: initialBundle?.expense.revision ?? 1,
        createdAt: initialBundle?.expense.createdAt ?? now,
        updatedAt: now,
        deletedAt: null,
      },
      payers: payerValidation.payers.map((p) => ({
        id: generateUuid(),
        expenseId,
        groupId,
        memberId: p.memberId,
        amountMinor: p.amountMinor,
      })),
      splits: splitPreview.splits.map((s) => ({
        id: generateUuid(),
        expenseId,
        groupId,
        memberId: s.memberId,
        owedMinor: s.owedMinor,
        shareValue: s.shareValue,
        included: s.included,
      })),
    };

    await onSubmit(bundle);
    showToast(initialBundle ? 'Expense updated!' : 'Expense added!');
  };

  const quickStepsMinor =
    currencyCfg.decimals === 0 ? [100, 500, 1000] : [10000, 25000, 50000, 100000];
  const includedCount = members.filter((m) => includedMap[m.id] ?? true).length;
  const currentCatMeta = EXPENSE_CATEGORY_META[category];
  const autoCategoryTitle =
    preferences.language === 'hi' ? currentCatMeta.defaultTitleHi : currentCatMeta.defaultTitleEn;
  const isCustomRequired = category === 'other';

  const visibleSplitMethods = isFamilyGroup ? FAMILY_SPLIT_METHODS : FRIENDS_SPLIT_METHODS;
  const totalActiveShares =
    splitMethod === 'shares'
      ? participantInputs.reduce((acc, p) => acc + (p.included && p.shareValue > 0 ? p.shareValue : 0), 0)
      : 0;
  const splitHintText =
    splitMethod === 'shares' && isFamilyGroup
      ? t.expenseForm.byMembersTip
      : splitMethod === 'exact' || splitMethod === 'unequal'
        ? t.expenseForm.exactTip
        : t.expenseForm.excludeTip;

  return (
    <View style={styles.container}>
      {formError ? (
        <Card
          palette={palette}
          style={{ backgroundColor: palette.negativeSoft, borderColor: palette.negative }}>
          <Text style={{ color: palette.negative, fontWeight: '700', fontSize: 13 }}>
            {formError}
          </Text>
        </Card>
      ) : null}

      <Card palette={palette} style={{ paddingVertical: AppSpacing.xl }}>
        <Text style={[styles.heroAmountLabel, { color: palette.textMuted }]}>
          {t.expenseForm.amount} ({currency})
        </Text>
        <View style={styles.heroAmountInputRow}>
          <Text style={[styles.heroCurrencySymbol, { color: palette.primary }]}>
            {currencyCfg.symbol}
          </Text>
          <TextInput
            value={amountInput}
            onChangeText={setAmountInput}
            placeholder="0"
            placeholderTextColor={palette.textMuted}
            keyboardType="decimal-pad"
            style={[
              styles.heroAmountInput,
              isTiny ? { fontSize: 34, minWidth: 96 } : null,
              { color: palette.text },
            ]}
          />
        </View>

        <View style={styles.quickAmountsRow}>
          {quickStepsMinor.map((amt) => (
            <ScalePressable
              key={amt}
              onPress={() => addQuickAmountMinor(amt)}
              style={[
                styles.quickAmountChip,
                { backgroundColor: palette.primarySoft, borderColor: palette.border },
              ]}>
              <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '800' }}>
                +{formatMoney(amt, currency, { omitZeroDecimals: true })}
              </Text>
            </ScalePressable>
          ))}
          {amountMinor > 0 ? (
            <ScalePressable
              onPress={() => setAmountInput('')}
              style={[
                styles.quickAmountChip,
                { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
              ]}>
              <Text style={{ color: palette.textSecondary, fontSize: 12, fontWeight: '700' }}>
                Clear
              </Text>
            </ScalePressable>
          ) : null}
        </View>

        <Text
          style={[
            styles.sectionLabel,
            { color: palette.textSecondary, marginTop: AppSpacing.lg },
          ]}>
          {t.expenseForm.category}
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryScroll}>
          {ORDERED_EXPENSE_CATEGORIES.map((cat) => {
            const meta = EXPENSE_CATEGORY_META[cat];
            const selected = category === cat;

            return (
              <ScalePressable
                key={cat}
                onPress={() => setCategory(cat)}
                style={[
                  styles.categoryChip,
                  {
                    backgroundColor: selected
                      ? palette.primarySoft
                      : palette.surfaceMuted,
                    borderColor: selected ? palette.primary : palette.border,
                  },
                ]}>
                <View
                  style={[
                    styles.catMiniIcon,
                    {
                      backgroundColor:
                        palette.mode === 'dark' ? meta.bgDark : meta.bgLight,
                    },
                  ]}>
                  <Ionicons
                    name={meta.icon as keyof typeof Ionicons.glyphMap}
                    size={15}
                    color={meta.color}
                  />
                </View>
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: selected ? '800' : '600',
                    color: selected ? palette.primary : palette.text,
                  }}>
                  {t.categories[cat]}
                </Text>
              </ScalePressable>
            );
          })}
        </ScrollView>

        <View style={{ marginTop: AppSpacing.md }}>
          <InputField
            palette={palette}
            label={
              isCustomRequired
                ? t.expenseForm.descriptionRequiredHint
                : t.expenseForm.descriptionOptionalHint
            }
            placeholder={
              isCustomRequired
                ? t.expenseForm.descriptionOtherPlaceholder
                : `${t.expenseForm.descriptionPlaceholder} "${autoCategoryTitle}"`
            }
            value={description}
            onChangeText={setDescription}
          />
        </View>
      </Card>

      <Card palette={palette}>
        <View style={styles.rowBetween}>
          <Text style={[styles.sectionLabel, { color: palette.textSecondary, marginBottom: 0 }]}>
            {t.expenseForm.paidBy}
          </Text>
          <View style={styles.switchRow}>
            <Text style={{ color: palette.textSecondary, fontSize: 12, fontWeight: '600' }}>
              {t.expenseForm.multiplePayersToggle}
            </Text>
            <Switch
              value={multiPayer}
              onValueChange={setMultiPayer}
              trackColor={{ false: palette.borderStrong, true: palette.primary }}
            />
          </View>
        </View>

        {!multiPayer ? (
          <View style={styles.memberPills}>
            {members.map((m) => {
              const selected = singlePayerId === m.id;

              return (
                <ScalePressable
                  key={m.id}
                  onPress={() => setSinglePayerId(m.id)}
                  style={[
                    styles.memberPill,
                    {
                      backgroundColor: selected ? palette.primary : palette.surfaceMuted,
                      borderColor: selected ? palette.primary : palette.border,
                    },
                  ]}>
                  <Avatar name={m.displayName} palette={palette} size={22} highlighted={selected} />
                  <Text
                    style={{
                      color: selected ? palette.primaryText : palette.text,
                      fontWeight: '700',
                      fontSize: 13,
                    }}>
                    {m.displayName}
                  </Text>
                </ScalePressable>
              );
            })}
          </View>
        ) : (
          <View style={{ marginTop: AppSpacing.sm, gap: AppSpacing.sm }}>
            {members.map((m) => (
              <View key={m.id} style={styles.splitMemberRow}>
                <Avatar name={m.displayName} palette={palette} size={34} />
                <Text
                  style={[styles.memberName, { color: palette.text }]}
                  numberOfLines={2}>
                  {m.displayName}
                </Text>
                <TextInput
                  value={multiPayerInputs[m.id] ?? ''}
                  onChangeText={(txt) =>
                    setMultiPayerInputs((prev) => ({ ...prev, [m.id]: txt }))
                  }
                  placeholder="0"
                  placeholderTextColor={palette.textMuted}
                  keyboardType="decimal-pad"
                  style={[
                    styles.smallInput,
                    isTiny ? { width: 76 } : null,
                    {
                      color: palette.text,
                      backgroundColor: palette.surfaceMuted,
                      borderColor: palette.border,
                    },
                  ]}
                />
              </View>
            ))}
            {payerValidation && !payerValidation.ok ? (
              <Text style={{ color: palette.negative, fontSize: 12, fontWeight: '600' }}>
                {payerValidation.error}
              </Text>
            ) : null}
          </View>
        )}
      </Card>

      <Card palette={palette}>
        <View style={styles.rowBetween}>
          <Text style={[styles.sectionLabel, { color: palette.textSecondary, marginBottom: 0 }]}>
            {t.expenseForm.splitMethod}
          </Text>
          {splitMethod === 'equal' && amountMinor > 0 && includedCount > 0 && splitPreview?.ok ? (
            <Badge
              label={`${formatMoney(Math.floor(amountMinor / includedCount), currency, { omitZeroDecimals: true })} / ${isFamilyGroup ? 'family' : 'person'}`}
              color={palette.primary}
              backgroundColor={palette.primarySoft}
            />
          ) : splitMethod === 'shares' &&
            amountMinor > 0 &&
            totalActiveShares > 0 &&
            splitPreview?.ok ? (
            <Badge
              label={`${formatMoney(Math.floor(amountMinor / totalActiveShares), currency, { omitZeroDecimals: true })} / ${isFamilyGroup ? 'person' : 'share'} (${totalActiveShares})`}
              color={palette.primary}
              backgroundColor={palette.primarySoft}
            />
          ) : null}
        </View>

        <SegmentedControl
          palette={palette}
          value={splitMethod === 'unequal' ? 'exact' : splitMethod}
          onChange={handleMethodChange}
          options={visibleSplitMethods.map((m) => ({
            id: m,
            label: m === 'shares' && isFamilyGroup ? t.splitMethods.byMembers : t.splitMethods[m],
          }))}
        />

        <View
          style={{
            marginTop: AppSpacing.sm,
            paddingHorizontal: 10,
            paddingVertical: 8,
            borderRadius: AppRadius.sm,
            backgroundColor: palette.surfaceMuted,
          }}>
          <Text style={{ color: palette.textSecondary, fontSize: 12, lineHeight: 17 }}>
            {splitHintText}
          </Text>
        </View>

        <View style={{ marginTop: AppSpacing.md, gap: AppSpacing.sm }}>
          {members.map((m) => {
            const included = includedMap[m.id] ?? true;
            const computed = splitPreview?.ok
              ? splitPreview.splits.find((s) => s.memberId === m.id)
              : undefined;

            return (
              <View
                key={m.id}
                style={[
                  styles.splitMemberRow,
                  {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: palette.border,
                    paddingBottom: AppSpacing.sm,
                    opacity: included ? 1 : 0.45,
                  },
                ]}>
                <Pressable
                  onPress={() => {
                    triggerHaptic('selection');
                    setIncludedMap((prev) => ({ ...prev, [m.id]: !included }));
                  }}
                  hitSlop={6}
                  style={styles.checkWrap}>
                  <Ionicons
                    name={included ? 'checkbox' : 'square-outline'}
                    size={22}
                    color={included ? palette.primary : palette.textMuted}
                  />
                </Pressable>

                <Avatar name={m.displayName} palette={palette} size={32} />

                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    style={[styles.memberName, { color: palette.text }]}
                    numberOfLines={2}>
                    {m.displayName}
                  </Text>
                  <Text style={{ fontSize: 12, color: palette.textMuted, fontWeight: '600' }}>
                    {isFamilyGroup ? `${m.memberCount} ${t.createGroup.membersCountLabel} · ` : ''}
                    {included
                      ? computed
                        ? formatMoney(computed.owedMinor, currency)
                        : formatMoney(0, currency)
                      : t.expenseForm.excluded}
                  </Text>
                </View>

                {included && splitMethod !== 'equal' ? (
                  <View style={styles.shareInputWrap}>
                    <TextInput
                      value={shareInputMap[m.id] ?? ''}
                      onChangeText={(txt) =>
                        setShareInputMap((prev) => ({ ...prev, [m.id]: txt }))
                      }
                      placeholder="0"
                      placeholderTextColor={palette.textMuted}
                      keyboardType={splitMethod === 'shares' ? 'number-pad' : 'decimal-pad'}
                      style={[
                        styles.smallInput,
                        isTiny ? { width: 72 } : null,
                        {
                          color: palette.text,
                          backgroundColor: palette.surfaceMuted,
                          borderColor: palette.border,
                        },
                      ]}
                    />
                    <Text style={{ color: palette.textMuted, fontSize: 12, minWidth: 16 }}>
                      {splitMethod === 'percentage'
                        ? '%'
                        : splitMethod === 'shares'
                          ? 'x'
                          : currencyCfg.symbol}
                    </Text>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>

        {splitPreview ? (
          <View style={{ marginTop: AppSpacing.md }}>
            {splitPreview.ok ? (
              <Badge
                label={`✓ ${t.expenseForm.exactMatched} (${formatMoney(amountMinor, currency)})`}
                color={palette.positive}
                backgroundColor={palette.positiveSoft}
              />
            ) : (
              <Badge
                label={
                  splitPreview.error.deltaMinor !== undefined
                    ? `${splitPreview.error.deltaMinor > 0 ? t.expenseForm.remaining : t.expenseForm.overAllocated}: ${formatMoney(Math.abs(splitPreview.error.deltaMinor), currency)}`
                    : splitPreview.error.deltaBps !== undefined
                      ? `${splitPreview.error.deltaBps > 0 ? t.expenseForm.remaining : t.expenseForm.overAllocated}: ${bpsToPercentInput(Math.abs(splitPreview.error.deltaBps))}%`
                      : splitPreview.error.message
                }
                color={palette.negative}
                backgroundColor={palette.negativeSoft}
              />
            )}
          </View>
        ) : null}
      </Card>

      <Card palette={palette}>
        <Pressable
          onPress={() => setShowExtras((prev) => !prev)}
          style={styles.extrasToggle}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="calendar-outline" size={18} color={palette.primary} />
            <Text style={{ color: palette.text, fontWeight: '700', fontSize: 14 }}>
              {expenseDate === todayIsoDate() ? 'Today' : expenseDate} · Notes & Receipt
            </Text>
          </View>
          <Ionicons
            name={showExtras ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={palette.textMuted}
          />
        </Pressable>

        {showExtras ? (
          <View style={{ marginTop: AppSpacing.md }}>
            <InputField
              palette={palette}
              label={t.expenseForm.date}
              placeholder="YYYY-MM-DD"
              value={expenseDate}
              onChangeText={setExpenseDate}
            />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: -8, marginBottom: AppSpacing.md }}>
              <Pressable
                onPress={() => setExpenseDate(todayIsoDate())}
                style={[styles.chipMini, { backgroundColor: palette.primarySoft }]}>
                <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '700' }}>
                  Today
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setExpenseDate(yesterdayIsoDate())}
                style={[
                  styles.chipMini,
                  { backgroundColor: palette.surfaceMuted, borderWidth: 1, borderColor: palette.border },
                ]}>
                <Text style={{ color: palette.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  Yesterday
                </Text>
              </Pressable>
            </View>
            <InputField
              palette={palette}
              label={t.expenseForm.notes}
              placeholder={t.expenseForm.notesPlaceholder}
              value={notes}
              onChangeText={setNotes}
              multiline
            />
            <InputField
              palette={palette}
              label={t.expenseForm.receiptRef}
              placeholder={t.expenseForm.receiptPlaceholder}
              value={receiptRef}
              onChangeText={setReceiptRef}
              rightElement={
                <Pressable
                  onPress={() => void handlePickReceipt()}
                  style={[styles.chipMini, { backgroundColor: palette.primarySoft }]}>
                  <Ionicons name="attach-outline" size={16} color={palette.primary} />
                </Pressable>
              }
            />
          </View>
        ) : null}
      </Card>

      <Button
        palette={palette}
        title={initialBundle ? t.expenseForm.updateExpense : t.expenseForm.saveExpense}
        icon="checkmark-circle-outline"
        loading={submitting}
        onPress={() => void handleSave()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: AppSpacing.md,
  },
  heroAmountLabel: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  heroAmountInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    gap: 6,
  },
  heroCurrencySymbol: {
    fontSize: 32,
    fontWeight: '800',
  },
  heroAmountInput: {
    fontSize: 42,
    fontWeight: '800',
    minWidth: 110,
    maxWidth: '82%',
    flexShrink: 1,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    paddingVertical: 4,
  },
  quickAmountsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: AppSpacing.sm,
  },
  quickAmountChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: AppRadius.full,
    borderWidth: 1,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
    flexShrink: 1,
  },
  categoryScroll: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: AppRadius.full,
    borderWidth: 1,
  },
  catMiniIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: AppSpacing.sm,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  memberPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  memberPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: AppRadius.full,
    borderWidth: 1,
  },
  splitMemberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
  },
  checkWrap: {
    padding: 4,
  },
  memberName: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  shareInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  smallInput: {
    width: 84,
    height: 40,
    borderWidth: 1,
    borderRadius: AppRadius.sm,
    paddingHorizontal: 10,
    textAlign: 'right',
    fontSize: 16,
    fontWeight: '700',
  },
  extrasToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chipMini: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: AppRadius.sm,
  },
});

import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import {
  Button,
  Card,
  InputField,
  ScalePressable,
  ScreenContainer,
  useResponsiveLayout,
} from '@/components/ui/Primitives';
import { GROUP_TYPE_META, PRIMARY_GROUP_TYPES } from '@/domain/categories';
import { CURRENCY_LIST } from '@/domain/money';
import type { CurrencyCode } from '@/domain/types';
import { CreateGroupFormSchema } from '@/domain/validation';
import { useApp } from '@/state/AppContext';
import { AppRadius, AppSpacing } from '@/theme/tokens';

interface DraftParticipant {
  displayName: string;
  memberCount: number;
}

function StepperControl({
  value,
  onChange,
  label,
  palette,
}: {
  value: number;
  onChange: (next: number) => void;
  label: string;
  palette: ReturnType<typeof useApp>['palette'];
}) {
  return (
    <View style={styles.stepperInlineRow}>
      <Text style={{ color: palette.textSecondary, fontSize: 13, fontWeight: '600', flex: 1 }}>
        {label}
      </Text>
      <View
        style={[
          styles.stepperBox,
          { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
        ]}>
        <Pressable
          onPress={() => onChange(Math.max(1, value - 1))}
          hitSlop={6}
          style={styles.stepperBtn}>
          <Ionicons name="remove" size={16} color={palette.text} />
        </Pressable>
        <Text style={[styles.stepperVal, { color: palette.text }]}>{value}</Text>
        <Pressable
          onPress={() => onChange(Math.min(50, value + 1))}
          hitSlop={6}
          style={styles.stepperBtn}>
          <Ionicons name="add" size={16} color={palette.primary} />
        </Pressable>
      </View>
    </View>
  );
}

export default function CreateGroupScreen() {
  const router = useRouter();
  const { palette, t, preferences, createGroup, syncState, showToast } = useApp();
  const { width, isTiny } = useResponsiveLayout();

  const [name, setName] = useState('');
  const [type, setType] = useState<'friends' | 'family'>('friends');
  const [ownerGroupName, setOwnerGroupName] = useState(preferences.displayName);
  const [ownerMemberCount, setOwnerMemberCount] = useState(2);
  const [currency, setCurrency] = useState<CurrencyCode>('INR');
  const [allowMemberEditAll, setAllowMemberEditAll] = useState(true);
  const [participantDraft, setParticipantDraft] = useState('');
  const [participantCountDraft, setParticipantCountDraft] = useState(2);
  const [participants, setParticipants] = useState<DraftParticipant[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isFamily = type === 'family';

  const handleAddParticipant = () => {
    const clean = participantDraft.trim();
    if (!clean) return;
    if (!participants.some((f) => f.displayName.toLowerCase() === clean.toLowerCase())) {
      setParticipants((prev) => [
        ...prev,
        { displayName: clean, memberCount: isFamily ? participantCountDraft : 1 },
      ]);
    }
    setParticipantDraft('');
    setParticipantCountDraft(2);
  };

  const handleCreate = async () => {
    setError(null);
    const parsed = CreateGroupFormSchema.safeParse({
      name,
      type,
      currency,
      allowMemberEditAll,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid group details.');
      return;
    }

    const extraParticipants = participantDraft.trim()
      ? [
          ...participants,
          {
            displayName: participantDraft.trim(),
            memberCount: isFamily ? participantCountDraft : 1,
          },
        ]
      : participants;

    setSaving(true);
    try {
      const group = await createGroup({
        name: parsed.data.name,
        type: parsed.data.type,
        currency: parsed.data.currency,
        allowMemberEditAll: parsed.data.allowMemberEditAll,
        ownerDisplayName: ownerGroupName.trim() || undefined,
        ownerMemberCount: isFamily ? ownerMemberCount : 1,
        friendNames: extraParticipants,
      });
      showToast(`Created "${group.name}"`);
      router.replace(`/group/${group.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenContainer palette={palette}>
      <View style={{ gap: AppSpacing.md }}>
        {!syncState.isOnline ? (
          <Card
            palette={palette}
            style={{ backgroundColor: palette.warningSoft, borderColor: palette.warning }}>
            <Text style={{ color: palette.warning, fontSize: 13, fontWeight: '600' }}>
              {t.createGroup.offlineNotice}
            </Text>
          </Card>
        ) : null}

        {error ? (
          <Card
            palette={palette}
            style={{ backgroundColor: palette.negativeSoft, borderColor: palette.negative }}>
            <Text style={{ color: palette.negative, fontSize: 13, fontWeight: '700' }}>
              {error}
            </Text>
          </Card>
        ) : null}

        <Card palette={palette}>
          <Text style={[styles.label, { color: palette.textSecondary }]}>
            {t.createGroup.groupType}
          </Text>
          <View style={styles.modeCardsRow}>
            {PRIMARY_GROUP_TYPES.map((gt) => {
              const meta = GROUP_TYPE_META[gt];
              const active = type === gt;
              const hint = gt === 'family' ? t.createGroup.familyHint : t.createGroup.friendsHint;
              const modeBasisStyle =
                width < 340
                  ? styles.modeCardFull
                  : PRIMARY_GROUP_TYPES.length > 2 && width >= 600
                    ? styles.modeCardThreeCol
                    : styles.modeCardTwoCol;
              return (
                <ScalePressable
                  key={gt}
                  onPress={() => {
                    setType(gt);
                    if (gt === 'family' && ownerGroupName === preferences.displayName) {
                      setOwnerGroupName('');
                    } else if (gt === 'friends' && !ownerGroupName && preferences.displayName) {
                      setOwnerGroupName(preferences.displayName);
                    }
                  }}
                  style={[
                    styles.modeCard,
                    modeBasisStyle,
                    {
                      backgroundColor: active ? palette.primarySoft : palette.surfaceMuted,
                      borderColor: active ? palette.primary : palette.border,
                    },
                  ]}>
                  <View
                    style={[
                      styles.modeIconCircle,
                      { backgroundColor: palette.mode === 'dark' ? meta.bgDark : meta.bgLight },
                    ]}>
                    <Ionicons
                      name={meta.icon as keyof typeof Ionicons.glyphMap}
                      size={22}
                      color={meta.color}
                    />
                  </View>
                  <Text
                    style={{
                      color: active ? palette.primary : palette.text,
                      fontWeight: '800',
                      fontSize: 15,
                      width: '100%',
                    }}>
                    {t.groupTypes[gt]}
                  </Text>
                  <Text
                    style={{
                      color: palette.textSecondary,
                      fontSize: 11,
                      lineHeight: 15,
                      width: '100%',
                    }}>
                    {hint}
                  </Text>
                </ScalePressable>
              );
            })}
          </View>

          <View style={{ marginTop: AppSpacing.md }}>
            <InputField
              palette={palette}
              label={t.createGroup.groupName}
              placeholder={t.createGroup.groupNamePlaceholder}
              value={name}
              onChangeText={setName}
            />

            <InputField
              palette={palette}
              label={isFamily ? t.createGroup.yourFamilyLabel : t.createGroup.yourNameLabel}
              placeholder={
                isFamily ? t.createGroup.yourFamilyPlaceholder : t.joinGroup.displayNameLabel
              }
              value={ownerGroupName}
              onChangeText={setOwnerGroupName}
            />

            {isFamily ? (
              <View style={{ marginBottom: AppSpacing.md }}>
                <StepperControl
                  value={ownerMemberCount}
                  onChange={setOwnerMemberCount}
                  label={t.createGroup.membersCountLabel}
                  palette={palette}
                />
              </View>
            ) : null}
          </View>

          <Text style={[styles.label, { color: palette.textSecondary }]}>
            {t.createGroup.currency}
          </Text>
          <View style={styles.grid}>
            {CURRENCY_LIST.map((cur) => {
              const active = currency === cur.code;
              return (
                <ScalePressable
                  key={cur.code}
                  onPress={() => setCurrency(cur.code)}
                  style={[
                    styles.currencyChip,
                    {
                      backgroundColor: active ? palette.primary : palette.surfaceMuted,
                      borderColor: active ? palette.primary : palette.border,
                    },
                  ]}>
                  <Text
                    style={{
                      color: active ? palette.primaryText : palette.text,
                      fontWeight: '700',
                      fontSize: 13,
                    }}>
                    {cur.symbol} {cur.code}
                  </Text>
                </ScalePressable>
              );
            })}
          </View>
        </Card>

        <Card palette={palette}>
          <Text style={[styles.label, { color: palette.textSecondary }]}>
            {isFamily ? t.createGroup.addFamiliesOptional : t.createGroup.addFriendsOptional}
          </Text>
          {isFamily ? (
            <View style={{ gap: AppSpacing.sm }}>
              <TextInput
                value={participantDraft}
                onChangeText={setParticipantDraft}
                placeholder={t.createGroup.familyPlaceholder}
                placeholderTextColor={palette.textMuted}
                onSubmitEditing={handleAddParticipant}
                style={[
                  styles.friendInputFull,
                  {
                    color: palette.text,
                    backgroundColor: palette.surfaceMuted,
                    borderColor: palette.border,
                  },
                ]}
              />
              <StepperControl
                value={participantCountDraft}
                onChange={setParticipantCountDraft}
                label={t.createGroup.membersCountLabel}
                palette={palette}
              />
              <Button
                palette={palette}
                title={t.common.add}
                icon="add-circle-outline"
                variant="secondary"
                onPress={handleAddParticipant}
              />
            </View>
          ) : (
            <View style={[styles.addRow, isTiny ? { flexDirection: 'column', alignItems: 'stretch' } : null]}>
              <TextInput
                value={participantDraft}
                onChangeText={setParticipantDraft}
                placeholder={t.createGroup.friendPlaceholder}
                placeholderTextColor={palette.textMuted}
                onSubmitEditing={handleAddParticipant}
                style={[
                  styles.friendInput,
                  isTiny ? { flex: 0, width: '100%' } : null,
                  {
                    color: palette.text,
                    backgroundColor: palette.surfaceMuted,
                    borderColor: palette.border,
                  },
                ]}
              />
              <Button
                palette={palette}
                title={t.common.add}
                variant="secondary"
                onPress={handleAddParticipant}
              />
            </View>
          )}

          {participants.length > 0 ? (
            <View style={styles.friendsList}>
              {participants.map((p) => (
                <ScalePressable
                  key={p.displayName}
                  onPress={() =>
                    setParticipants((prev) =>
                      prev.filter((x) => x.displayName !== p.displayName),
                    )
                  }
                  style={[
                    styles.friendTag,
                    { backgroundColor: palette.primarySoft, borderColor: palette.primary },
                  ]}>
                  <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 13 }}>
                    {isFamily ? `${p.displayName} (${p.memberCount})` : p.displayName}
                  </Text>
                  <Ionicons name="close-circle" size={16} color={palette.primary} />
                </ScalePressable>
              ))}
            </View>
          ) : null}

          <View style={styles.permissionRow}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: palette.text, fontWeight: '700', fontSize: 14 }}>
                {t.createGroup.allowMemberEditAll}
              </Text>
              <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 2 }}>
                {t.createGroup.allowMemberEditAllHint}
              </Text>
            </View>
            <Switch
              value={allowMemberEditAll}
              onValueChange={setAllowMemberEditAll}
              trackColor={{ false: palette.borderStrong, true: palette.primary }}
            />
          </View>
        </Card>

        <Button
          palette={palette}
          title={t.createGroup.createButton}
          icon="checkmark-circle-outline"
          loading={saving}
          onPress={() => void handleCreate()}
        />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
  },
  modeCardsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: AppSpacing.sm,
    width: '100%',
  },
  modeCard: {
    minWidth: 0,
    maxWidth: '100%',
    borderWidth: 1.5,
    borderRadius: AppRadius.lg,
    padding: AppSpacing.md,
    gap: 6,
  },
  modeCardFull: {
    flexBasis: '100%',
    flexGrow: 1,
  },
  modeCardTwoCol: {
    flexBasis: '46%',
    flexGrow: 1,
  },
  modeCardThreeCol: {
    flexBasis: '31%',
    flexGrow: 1,
  },
  modeIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  stepperInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.sm,
  },
  stepperBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: AppRadius.md,
    height: 44,
    paddingHorizontal: 4,
  },
  stepperBtn: {
    width: 30,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperVal: {
    minWidth: 24,
    textAlign: 'center',
    fontWeight: '800',
    fontSize: 15,
    fontVariant: ['tabular-nums'],
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  currencyChip: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: AppRadius.full,
    borderWidth: 1,
  },
  addRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  friendInput: {
    flex: 1,
    minWidth: 0,
    height: 48,
    borderWidth: 1,
    borderRadius: AppRadius.md,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  friendInputFull: {
    width: '100%',
    height: 48,
    borderWidth: 1,
    borderRadius: AppRadius.md,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  friendsList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: AppSpacing.md,
  },
  friendTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: AppRadius.full,
    borderWidth: 1,
  },
  permissionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: AppSpacing.lg,
  },
});

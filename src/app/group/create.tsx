import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import {
  Button,
  Card,
  InputField,
  ScalePressable,
  ScreenContainer,
} from '@/components/ui/Primitives';
import { GROUP_TYPE_META, PRIMARY_GROUP_TYPES } from '@/domain/categories';
import { CURRENCY_LIST } from '@/domain/money';
import type { CurrencyCode } from '@/domain/types';
import { CreateGroupFormSchema } from '@/domain/validation';
import { useApp } from '@/state/AppContext';
import { AppRadius, AppSpacing } from '@/theme/tokens';

export default function CreateGroupScreen() {
  const router = useRouter();
  const { palette, t, preferences, createGroup, syncState, showToast } = useApp();

  const [name, setName] = useState('');
  const [type, setType] = useState<'friends' | 'family'>('friends');
  const [ownerGroupName, setOwnerGroupName] = useState(preferences.displayName);
  const [currency, setCurrency] = useState<CurrencyCode>('INR');
  const [allowMemberEditAll, setAllowMemberEditAll] = useState(true);
  const [participantDraft, setParticipantDraft] = useState('');
  const [participantNames, setParticipantNames] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isFamily = type === 'family';

  const handleAddParticipant = () => {
    const clean = participantDraft.trim();
    if (!clean) return;
    if (!participantNames.some((f) => f.toLowerCase() === clean.toLowerCase())) {
      setParticipantNames((prev) => [...prev, clean]);
    }
    setParticipantDraft('');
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
      ? [...participantNames, participantDraft.trim()]
      : participantNames;

    setSaving(true);
    try {
      const group = await createGroup({
        name: parsed.data.name,
        type: parsed.data.type,
        currency: parsed.data.currency,
        allowMemberEditAll: parsed.data.allowMemberEditAll,
        ownerDisplayName: ownerGroupName.trim() || undefined,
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
                    }}>
                    {t.groupTypes[gt]}
                  </Text>
                  <Text
                    style={{
                      color: palette.textSecondary,
                      fontSize: 11,
                      lineHeight: 15,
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
              autoFocus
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
          <View style={styles.addRow}>
            <TextInput
              value={participantDraft}
              onChangeText={setParticipantDraft}
              placeholder={
                isFamily ? t.createGroup.familyPlaceholder : t.createGroup.friendPlaceholder
              }
              placeholderTextColor={palette.textMuted}
              onSubmitEditing={handleAddParticipant}
              style={[
                styles.friendInput,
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

          {participantNames.length > 0 ? (
            <View style={styles.friendsList}>
              {participantNames.map((fn) => (
                <ScalePressable
                  key={fn}
                  onPress={() => setParticipantNames((prev) => prev.filter((x) => x !== fn))}
                  style={[
                    styles.friendTag,
                    { backgroundColor: palette.primarySoft, borderColor: palette.primary },
                  ]}>
                  <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 13 }}>
                    {fn}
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
    gap: AppSpacing.sm,
  },
  modeCard: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: AppRadius.lg,
    padding: AppSpacing.md,
    gap: 6,
  },
  modeIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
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
    height: 48,
    borderWidth: 1,
    borderRadius: AppRadius.md,
    paddingHorizontal: 12,
    fontSize: 14,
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

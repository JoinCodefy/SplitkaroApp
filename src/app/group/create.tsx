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
import { GROUP_TYPE_META } from '@/domain/categories';
import { CURRENCY_LIST } from '@/domain/money';
import type { CurrencyCode, GroupType } from '@/domain/types';
import { CreateGroupFormSchema, GROUP_TYPES } from '@/domain/validation';
import { useApp } from '@/state/AppContext';
import { AppRadius, AppSpacing } from '@/theme/tokens';

export default function CreateGroupScreen() {
  const router = useRouter();
  const { palette, t, createGroup, syncState, showToast } = useApp();

  const [name, setName] = useState('');
  const [type, setType] = useState<GroupType>('friends');
  const [currency, setCurrency] = useState<CurrencyCode>('INR');
  const [allowMemberEditAll, setAllowMemberEditAll] = useState(true);
  const [friendDraft, setFriendDraft] = useState('');
  const [friendNames, setFriendNames] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleAddFriend = () => {
    const clean = friendDraft.trim();
    if (!clean) return;
    if (!friendNames.some((f) => f.toLowerCase() === clean.toLowerCase())) {
      setFriendNames((prev) => [...prev, clean]);
    }
    setFriendDraft('');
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

    const extraFriends = friendDraft.trim()
      ? [...friendNames, friendDraft.trim()]
      : friendNames;

    setSaving(true);
    try {
      const group = await createGroup({
        name: parsed.data.name,
        type: parsed.data.type,
        currency: parsed.data.currency,
        allowMemberEditAll: parsed.data.allowMemberEditAll,
        friendNames: extraFriends,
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
          <InputField
            palette={palette}
            label={t.createGroup.groupName}
            placeholder={t.createGroup.groupNamePlaceholder}
            value={name}
            onChangeText={setName}
            autoFocus
          />

          <Text style={[styles.label, { color: palette.textSecondary }]}>
            {t.createGroup.groupType}
          </Text>
          <View style={styles.grid}>
            {GROUP_TYPES.map((gt) => {
              const meta = GROUP_TYPE_META[gt];
              const active = type === gt;
              return (
                <ScalePressable
                  key={gt}
                  onPress={() => setType(gt)}
                  style={[
                    styles.typeChip,
                    {
                      backgroundColor: active ? palette.primarySoft : palette.surfaceMuted,
                      borderColor: active ? palette.primary : palette.border,
                    },
                  ]}>
                  <View
                    style={[
                      styles.typeMiniCircle,
                      { backgroundColor: palette.mode === 'dark' ? meta.bgDark : meta.bgLight },
                    ]}>
                    <Ionicons
                      name={meta.icon as keyof typeof Ionicons.glyphMap}
                      size={15}
                      color={meta.color}
                    />
                  </View>
                  <Text
                    style={{
                      color: active ? palette.primary : palette.text,
                      fontWeight: active ? '800' : '600',
                      fontSize: 13,
                    }}>
                    {t.groupTypes[gt]}
                  </Text>
                </ScalePressable>
              );
            })}
          </View>

          <Text style={[styles.label, { color: palette.textSecondary, marginTop: AppSpacing.md }]}>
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
            {t.createGroup.addFriendsOptional}
          </Text>
          <View style={styles.addRow}>
            <TextInput
              value={friendDraft}
              onChangeText={setFriendDraft}
              placeholder={t.createGroup.friendPlaceholder}
              placeholderTextColor={palette.textMuted}
              onSubmitEditing={handleAddFriend}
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
              onPress={handleAddFriend}
            />
          </View>

          {friendNames.length > 0 ? (
            <View style={styles.friendsList}>
              {friendNames.map((fn) => (
                <ScalePressable
                  key={fn}
                  onPress={() => setFriendNames((prev) => prev.filter((x) => x !== fn))}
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
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: AppRadius.full,
    borderWidth: 1,
  },
  typeMiniCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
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

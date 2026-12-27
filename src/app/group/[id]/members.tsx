import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Avatar, Badge, Button, Card, InputField, ScreenContainer } from '@/components/ui/Primitives';
import type { GroupMemberRecord, GroupRecord } from '@/domain/types';
import { useApp } from '@/state/AppContext';
import { AppRadius, AppSpacing } from '@/theme/tokens';

export default function MembersScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const navigation = useNavigation();
  const { repo, palette, t, identity, subscribeDataChanges, syncNow, addMember, updateMember, removeMember, showToast } = useApp();

  const [group, setGroup] = useState<GroupRecord | null>(null);
  const [members, setMembers] = useState<GroupMemberRecord[]>([]);
  const [newName, setNewName] = useState('');
  const [newCount, setNewCount] = useState(2);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editCountDraft, setEditCountDraft] = useState(1);
  const [busy, setBusy] = useState(false);

  const isFamilyGroup = group?.type === 'family';

  const loadData = useCallback(async () => {
    if (!id) return;
    const [g, m] = await Promise.all([repo.getGroup(id), repo.listMembers(id, false)]);
    setGroup(g);
    setMembers(m);
  }, [id, repo]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  useEffect(() => {
    return subscribeDataChanges(() => {
      void loadData();
    });
  }, [subscribeDataChanges, loadData]);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: isFamilyGroup ? t.members.familiesTitle : t.members.title,
    });
  }, [isFamilyGroup, navigation, t.members.familiesTitle, t.members.title]);

  const currentActor = members.find((m) => m.userId === identity?.userId);
  const isAdmin =
    currentActor?.role === 'owner' ||
    currentActor?.role === 'admin' ||
    group?.ownerUserId === identity?.userId;

  const handleAdd = async () => {
    const clean = newName.trim();
    if (!clean || !id) return;
    setBusy(true);
    try {
      await addMember(id, clean, isFamilyGroup ? newCount : 1);
      setNewName('');
      setNewCount(2);
      showToast(isFamilyGroup ? 'Family added!' : 'Member added!');
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRename = async (member: GroupMemberRecord) => {
    const clean = editDraft.trim();
    if (!clean) return;
    setBusy(true);
    try {
      await updateMember(member, {
        displayName: clean,
        memberCount: isFamilyGroup ? editCountDraft : member.memberCount,
      });
      setEditingId(null);
      showToast('Updated!');
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAdmin = async (member: GroupMemberRecord) => {
    if (member.role === 'owner') return;
    setBusy(true);
    try {
      await updateMember(member, { role: member.role === 'admin' ? 'member' : 'admin' });
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = (member: GroupMemberRecord) => {
    if (member.role === 'owner') return;
    const perform = async () => {
      setBusy(true);
      try {
        await removeMember(member);
        await loadData();
      } finally {
        setBusy(false);
      }
    };

    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(t.members.confirmRemove)) {
        void perform();
      }
      return;
    }

    Alert.alert(t.members.removeMember, t.members.confirmRemove, [
      { text: t.common.cancel, style: 'cancel' },
      { text: t.common.remove, style: 'destructive', onPress: () => void perform() },
    ]);
  };

  return (
    <ScreenContainer
      palette={palette}
      onRefresh={async () => {
        await syncNow();
        await loadData();
      }}>
      <View style={{ gap: AppSpacing.md }}>
        <Card palette={palette}>
          <InputField
            palette={palette}
            label={isFamilyGroup ? t.members.addFamily : t.members.addMember}
            placeholder={
              isFamilyGroup ? t.members.familyNamePlaceholder : t.members.memberNamePlaceholder
            }
            value={newName}
            onChangeText={setNewName}
            onSubmitEditing={() => void handleAdd()}
          />
          {isFamilyGroup ? (
            <View style={styles.stepperInlineRow}>
              <Text style={{ color: palette.textSecondary, fontSize: 13, fontWeight: '600', flex: 1 }}>
                {t.createGroup.membersCountLabel}
              </Text>
              <View
                style={[
                  styles.stepperBox,
                  { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                ]}>
                <Pressable
                  onPress={() => setNewCount((c) => Math.max(1, c - 1))}
                  style={styles.stepperBtn}>
                  <Ionicons name="remove" size={16} color={palette.text} />
                </Pressable>
                <Text style={[styles.stepperVal, { color: palette.text }]}>{newCount}</Text>
                <Pressable
                  onPress={() => setNewCount((c) => Math.min(50, c + 1))}
                  style={styles.stepperBtn}>
                  <Ionicons name="add" size={16} color={palette.primary} />
                </Pressable>
              </View>
            </View>
          ) : null}
          <Button
            palette={palette}
            title={isFamilyGroup ? t.members.addFamily : t.members.addMember}
            icon="person-add-outline"
            loading={busy}
            onPress={() => void handleAdd()}
          />
        </Card>

        <Card palette={palette}>
          <View style={{ gap: AppSpacing.md }}>
            {members.map((m) => {
              const isSelf = m.userId === identity?.userId;
              const canEditName = isAdmin || isSelf;
              const isEditing = editingId === m.id;

              return (
                <View
                  key={m.id}
                  style={[
                    styles.memberRow,
                    { borderBottomColor: palette.border },
                  ]}>
                  <Avatar name={m.displayName} palette={palette} size={40} highlighted={isSelf} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    {isEditing ? (
                      <View style={styles.editStack}>
                        <TextInput
                          value={editDraft}
                          onChangeText={setEditDraft}
                          style={[
                            styles.editInput,
                            {
                              color: palette.text,
                              backgroundColor: palette.surfaceMuted,
                              borderColor: palette.border,
                            },
                          ]}
                        />
                        <View style={styles.editControlsRow}>
                          {isFamilyGroup ? (
                            <View
                              style={[
                                styles.stepperMini,
                                {
                                  backgroundColor: palette.surfaceMuted,
                                  borderColor: palette.border,
                                },
                              ]}>
                              <Pressable
                                onPress={() => setEditCountDraft((c) => Math.max(1, c - 1))}
                                hitSlop={6}>
                                <Ionicons name="remove" size={14} color={palette.text} />
                              </Pressable>
                              <Text
                                style={{ color: palette.text, fontWeight: '800', fontSize: 13 }}>
                                {editCountDraft} {t.createGroup.membersCountLabel}
                              </Text>
                              <Pressable
                                onPress={() => setEditCountDraft((c) => Math.min(50, c + 1))}
                                hitSlop={6}>
                                <Ionicons name="add" size={14} color={palette.primary} />
                              </Pressable>
                            </View>
                          ) : null}
                          <Pressable
                            onPress={() => void handleSaveRename(m)}
                            style={[styles.iconAction, { backgroundColor: palette.primarySoft }]}>
                            <Ionicons name="checkmark" size={18} color={palette.primary} />
                          </Pressable>
                          <Pressable
                            onPress={() => setEditingId(null)}
                            style={[styles.iconAction, { backgroundColor: palette.surfaceMuted }]}>
                            <Ionicons name="close" size={18} color={palette.textMuted} />
                          </Pressable>
                        </View>
                      </View>
                    ) : (
                      <>
                        <View style={styles.nameBadges}>
                          <Text style={{ color: palette.text, fontWeight: '700', fontSize: 15 }}>
                            {m.displayName}
                            {isSelf ? ` (${t.common.you})` : ''}
                          </Text>
                          {isFamilyGroup ? (
                            <Badge
                              label={`${m.memberCount} ${t.createGroup.membersCountLabel}`}
                              color={palette.textSecondary}
                              backgroundColor={palette.surfaceMuted}
                            />
                          ) : null}
                          {m.role === 'owner' ? (
                            <Badge
                              label={t.members.ownerBadge}
                              color={palette.primary}
                              backgroundColor={palette.primarySoft}
                            />
                          ) : m.role === 'admin' ? (
                            <Badge
                              label={t.members.adminBadge}
                              color={palette.info}
                              backgroundColor={palette.infoSoft}
                            />
                          ) : null}
                        </View>
                        <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 2 }}>
                          {m.userId ? t.members.linkedBadge : t.members.localBadge}
                        </Text>
                      </>
                    )}
                  </View>

                  {!isEditing ? (
                    <View style={styles.actions}>
                      {canEditName ? (
                        <Pressable
                          onPress={() => {
                            setEditingId(m.id);
                            setEditDraft(m.displayName);
                            setEditCountDraft(m.memberCount || 1);
                          }}
                          hitSlop={8}>
                          <Ionicons name="create-outline" size={20} color={palette.textSecondary} />
                        </Pressable>
                      ) : null}
                      {isAdmin && m.role !== 'owner' ? (
                        <>
                          <Pressable onPress={() => void handleToggleAdmin(m)} hitSlop={8}>
                            <Ionicons
                              name={
                                m.role === 'admin'
                                  ? 'shield-checkmark'
                                  : 'shield-outline'
                              }
                              size={20}
                              color={m.role === 'admin' ? palette.info : palette.textSecondary}
                            />
                          </Pressable>
                          <Pressable onPress={() => handleRemove(m)} hitSlop={8}>
                            <Ionicons name="trash-outline" size={20} color={palette.negative} />
                          </Pressable>
                        </>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        </Card>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  stepperInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: AppSpacing.sm,
    marginBottom: AppSpacing.md,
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
  stepperMini: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: AppRadius.sm,
    paddingHorizontal: 10,
    height: 36,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
    paddingBottom: AppSpacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  nameBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexShrink: 0,
  },
  editStack: {
    gap: 8,
    width: '100%',
  },
  editControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  editInput: {
    width: '100%',
    height: 42,
    borderWidth: 1,
    borderRadius: AppRadius.sm,
    paddingHorizontal: 10,
    fontSize: 16,
  },
  iconAction: {
    width: 36,
    height: 36,
    borderRadius: AppRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

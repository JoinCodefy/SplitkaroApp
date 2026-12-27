import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import React, { useCallback, useLayoutEffect, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Avatar, Badge, Button, Card, InputField, ScreenContainer } from '@/components/ui/Primitives';
import type { GroupMemberRecord, GroupRecord } from '@/domain/types';
import { useApp } from '@/state/AppContext';
import { AppRadius, AppSpacing } from '@/theme/tokens';

export default function MembersScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const navigation = useNavigation();
  const { repo, palette, t, identity, addMember, updateMember, removeMember, showToast } = useApp();

  const [group, setGroup] = useState<GroupRecord | null>(null);
  const [members, setMembers] = useState<GroupMemberRecord[]>([]);
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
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
      await addMember(id, clean);
      setNewName('');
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
      await updateMember(member, { displayName: clean });
      setEditingId(null);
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
    <ScreenContainer palette={palette}>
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
                  <View style={{ flex: 1 }}>
                    {isEditing ? (
                      <View style={styles.editRow}>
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
                    ) : (
                      <>
                        <View style={styles.nameBadges}>
                          <Text style={{ color: palette.text, fontWeight: '700', fontSize: 15 }}>
                            {m.displayName}
                            {isSelf ? ` (${t.common.you})` : ''}
                          </Text>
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
  },
  editRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  editInput: {
    flex: 1,
    height: 38,
    borderWidth: 1,
    borderRadius: AppRadius.sm,
    paddingHorizontal: 10,
    fontSize: 14,
  },
  iconAction: {
    width: 34,
    height: 34,
    borderRadius: AppRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

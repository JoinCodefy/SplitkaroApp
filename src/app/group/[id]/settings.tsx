import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Button, Card, EmptyState, InputField, ScreenContainer } from '@/components/ui/Primitives';
import { GROUP_TYPE_META, PRIMARY_GROUP_TYPES } from '@/domain/categories';
import type { GroupSnapshot, GroupType } from '@/domain/types';
import {
  createGroupBackupDocument,
  generateGroupTextReport,
} from '@/services/backup/backupService';
import { useApp } from '@/state/AppContext';
import { AppRadius, AppSpacing } from '@/theme/tokens';
import { exportTextFile } from '@/utils/exportFile';

export default function GroupSettingsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { repo, palette, t, identity, subscribeDataChanges, updateGroup, deleteGroup } = useApp();

  const [snapshot, setSnapshot] = useState<GroupSnapshot | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<GroupType>('friends');
  const [allowMemberEditAll, setAllowMemberEditAll] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const loadData = useCallback(async () => {
    if (!id) return;
    const snap = await repo.getGroupSnapshot(id);
    setSnapshot(snap);
    if (snap) {
      setName(snap.group.name);
      setType(snap.group.type);
      setAllowMemberEditAll(snap.group.allowMemberEditAll);
    }
  }, [id, repo]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  useEffect(() => {
    return subscribeDataChanges(() => {
      if (!id) return;
      void repo.getGroupSnapshot(id).then((snap) => {
        if (snap) setSnapshot(snap);
      });
    });
  }, [id, repo, subscribeDataChanges]);

  if (!snapshot) {
    return (
      <ScreenContainer palette={palette}>
        <EmptyState palette={palette} icon="settings-outline" title={t.common.loading} subtitle="" />
      </ScreenContainer>
    );
  }

  if (snapshot.group.deletedAt) {
    return (
      <ScreenContainer palette={palette}>
        <EmptyState
          palette={palette}
          icon="trash-outline"
          title={t.groupSettings.deletedNoticeTitle}
          subtitle={t.groupSettings.deletedNoticeSubtitle}
          actionTitle={t.common.back}
          onAction={() => router.replace('/(tabs)')}
        />
      </ScreenContainer>
    );
  }

  const { group, members } = snapshot;
  const myMember = members.find((m) => m.userId === identity?.userId);
  const isAdmin =
    myMember?.role === 'owner' ||
    myMember?.role === 'admin' ||
    group.ownerUserId === identity?.userId;

  const handleSave = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      await updateGroup(group, {
        name: name.trim(),
        type,
        allowMemberEditAll,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const handleExportReport = async () => {
    const text = generateGroupTextReport(snapshot);
    const slug = group.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    await exportTextFile(`splitkaro-${slug}-report.txt`, text, 'text/plain');
  };

  const handleExportJson = async () => {
    const doc = await createGroupBackupDocument(repo, group.id);
    const slug = group.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    await exportTextFile(
      `splitkaro-${slug}-backup.json`,
      JSON.stringify(doc, null, 2),
      'application/json',
    );
  };

  const handleDeleteGroup = async () => {
    setSaving(true);
    try {
      await deleteGroup(group);
      router.replace('/(tabs)');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenContainer palette={palette}>
      <View style={{ gap: AppSpacing.md }}>
        <Card palette={palette}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>
            {t.groupSettings.editDetails}
          </Text>
          <InputField
            palette={palette}
            label={t.createGroup.groupName}
            value={name}
            onChangeText={setName}
            editable={isAdmin}
          />

          <Text style={[styles.subLabel, { color: palette.textSecondary }]}>
            {t.createGroup.groupType}
          </Text>
          <View style={styles.typeGrid}>
            {PRIMARY_GROUP_TYPES.map((gt) => {
              const meta = GROUP_TYPE_META[gt];
              const active = type === gt;
              return (
                <Pressable
                  key={gt}
                  disabled={!isAdmin}
                  onPress={() => setType(gt)}
                  style={[
                    styles.typeChip,
                    {
                      backgroundColor: active ? palette.primarySoft : palette.surfaceMuted,
                      borderColor: active ? palette.primary : palette.border,
                    },
                  ]}>
                  <Ionicons
                    name={meta.icon as keyof typeof Ionicons.glyphMap}
                    size={16}
                    color={active ? palette.primary : palette.textSecondary}
                  />
                  <Text
                    style={{
                      color: active ? palette.primary : palette.text,
                      fontWeight: active ? '700' : '500',
                      fontSize: 13,
                    }}>
                    {t.groupTypes[gt]}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.permissionRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: palette.text, fontWeight: '600', fontSize: 14 }}>
                {t.createGroup.allowMemberEditAll}
              </Text>
              <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 2 }}>
                {t.createGroup.allowMemberEditAllHint}
              </Text>
            </View>
            <Switch
              disabled={!isAdmin}
              value={allowMemberEditAll}
              onValueChange={setAllowMemberEditAll}
              trackColor={{ false: palette.borderStrong, true: palette.primary }}
            />
          </View>

          {isAdmin ? (
            <Button
              palette={palette}
              title={savedNotice ? `✓ ${t.common.done}` : t.groupSettings.saveChanges}
              loading={saving}
              onPress={() => void handleSave()}
              style={{ marginTop: AppSpacing.md }}
            />
          ) : null}
        </Card>

        <Card palette={palette} style={{ gap: AppSpacing.sm }}>
          <Text style={[styles.sectionTitle, { color: palette.text, marginBottom: 4 }]}>
            {t.groupSettings.reportsExport}
          </Text>
          <Button
            palette={palette}
            title={t.groupSettings.exportTextReport}
            icon="document-text-outline"
            variant="secondary"
            onPress={() => void handleExportReport()}
          />
          <Button
            palette={palette}
            title={t.groupSettings.exportGroupJson}
            icon="code-download-outline"
            variant="outline"
            onPress={() => void handleExportJson()}
          />
        </Card>

        {isAdmin ? (
          <Card palette={palette} style={{ borderColor: palette.negative }}>
            <Text style={[styles.sectionTitle, { color: palette.negative }]}>
              {t.groupSettings.dangerZone}
            </Text>
            {confirmingDelete ? (
              <View style={{ gap: AppSpacing.sm }}>
                <Text style={{ color: palette.textSecondary, fontSize: 13, lineHeight: 19 }}>
                  {t.groupSettings.confirmDeleteGroup}
                </Text>
                <View style={{ flexDirection: 'row', gap: AppSpacing.sm }}>
                  <Button
                    palette={palette}
                    title={t.common.cancel}
                    variant="outline"
                    disabled={saving}
                    onPress={() => setConfirmingDelete(false)}
                    style={{ flex: 1 }}
                  />
                  <Button
                    palette={palette}
                    title={t.common.delete}
                    icon="trash-outline"
                    variant="danger"
                    loading={saving}
                    onPress={() => void handleDeleteGroup()}
                    style={{ flex: 1 }}
                  />
                </View>
              </View>
            ) : (
              <Button
                palette={palette}
                title={t.groupSettings.deleteGroup}
                icon="trash-outline"
                variant="danger"
                loading={saving}
                onPress={() => setConfirmingDelete(true)}
              />
            )}
          </Card>
        ) : null}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: AppSpacing.md,
  },
  subLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
  },
  typeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  permissionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: AppSpacing.lg,
  },
});

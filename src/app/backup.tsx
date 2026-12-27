import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Badge, Button, Card, ScreenContainer } from '@/components/ui/Primitives';
import {
  type BackupImportInspection,
  createBackupDocument,
  inspectBackupJson,
} from '@/services/backup/backupService';
import { useApp } from '@/state/AppContext';
import { AppRadius, AppSpacing } from '@/theme/tokens';
import { exportTextFile, readTextFromPickedFile } from '@/utils/exportFile';

export default function BackupAndRestoreScreen() {
  const { repo, palette, t, refreshAll } = useApp();

  const [exporting, setExporting] = useState(false);
  const [exportedPreview, setExportedPreview] = useState<string | null>(null);
  const [copiedBackup, setCopiedBackup] = useState(false);

  const [importText, setImportText] = useState('');
  const [inspection, setInspection] = useState<BackupImportInspection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  const handleExportBackup = async () => {
    setExporting(true);
    setError(null);
    setStatusMsg(null);
    try {
      const doc = await createBackupDocument(repo);
      const json = JSON.stringify(doc, null, 2);
      setExportedPreview(json);
      const stamp = new Date().toISOString().slice(0, 10);
      await exportTextFile(`splitkaro-backup-${stamp}.json`, json, 'application/json');
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setExporting(false);
    }
  };

  const handleCopyBackup = async () => {
    if (!exportedPreview) return;
    await Clipboard.setStringAsync(exportedPreview);
    setCopiedBackup(true);
    setTimeout(() => setCopiedBackup(false), 2000);
  };

  const handlePickJsonFile = async () => {
    setError(null);
    setInspection(null);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/plain'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets[0]) return;
      const content = await readTextFromPickedFile(picked.assets[0]);
      setImportText(content);
      const res = await inspectBackupJson(repo, content);
      if (res.ok) {
        setInspection(res.inspection);
      } else {
        setError(res.error);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.backup.validationFailed);
    }
  };

  const handleInspectPaste = async () => {
    setError(null);
    setStatusMsg(null);
    setInspection(null);
    const res = await inspectBackupJson(repo, importText);
    if (res.ok) {
      setInspection(res.inspection);
    } else {
      setError(res.error);
    }
  };

  const handleApplyRestore = async () => {
    if (!inspection) return;
    setRestoring(true);
    setError(null);
    try {
      await repo.applyBackupImport(inspection.plan);
      await refreshAll();
      setInspection(null);
      setImportText('');
      setStatusMsg(t.backup.restoreSuccess);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setRestoring(false);
    }
  };

  return (
    <ScreenContainer palette={palette}>
      <View style={{ gap: AppSpacing.md }}>
        <Card palette={palette}>
          <Text style={[styles.title, { color: palette.text }]}>{t.backup.exportTitle}</Text>
          <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
            {t.backup.exportSubtitle}
          </Text>
          <Button
            palette={palette}
            title={t.backup.exportButton}
            icon="download-outline"
            loading={exporting}
            onPress={() => void handleExportBackup()}
          />
          {exportedPreview ? (
            <Button
              palette={palette}
              title={copiedBackup ? t.common.copied : t.common.copy}
              icon="copy-outline"
              variant="secondary"
              onPress={() => void handleCopyBackup()}
              style={{ marginTop: AppSpacing.sm }}
            />
          ) : null}
        </Card>

        <Card palette={palette}>
          <Text style={[styles.title, { color: palette.text }]}>{t.backup.importTitle}</Text>
          <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
            {t.backup.importSubtitle}
          </Text>

          <Button
            palette={palette}
            title={t.backup.pickFile}
            icon="document-outline"
            variant="secondary"
            onPress={() => void handlePickJsonFile()}
            style={{ marginBottom: AppSpacing.md }}
          />

          <TextInput
            value={importText}
            onChangeText={(txt) => {
              setImportText(txt);
              setInspection(null);
            }}
            placeholder={t.backup.pastePlaceholder}
            placeholderTextColor={palette.textMuted}
            multiline
            style={[
              styles.jsonInput,
              {
                color: palette.text,
                backgroundColor: palette.surfaceMuted,
                borderColor: palette.border,
              },
            ]}
          />

          <Button
            palette={palette}
            title={t.backup.inspectButton}
            icon="shield-checkmark-outline"
            variant="outline"
            disabled={!importText.trim()}
            onPress={() => void handleInspectPaste()}
            style={{ marginTop: AppSpacing.md }}
          />

          {error ? (
            <View
              style={[
                styles.box,
                { backgroundColor: palette.negativeSoft, borderColor: palette.negative },
              ]}>
              <Text style={{ color: palette.negative, fontSize: 13, fontWeight: '600' }}>
                {error}
              </Text>
            </View>
          ) : null}

          {statusMsg ? (
            <View
              style={[
                styles.box,
                { backgroundColor: palette.positiveSoft, borderColor: palette.positive },
              ]}>
              <Text style={{ color: palette.positive, fontSize: 13, fontWeight: '700' }}>
                {statusMsg}
              </Text>
            </View>
          ) : null}

          {inspection ? (
            <View
              style={[
                styles.previewBox,
                { backgroundColor: palette.surfaceMuted, borderColor: palette.primary },
              ]}>
              <View style={styles.previewHeader}>
                <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15 }}>
                  {t.backup.confirmRestoreTitle}
                </Text>
                <Badge
                  label={`v${inspection.document.schemaVersion} · SHA256 OK`}
                  color={palette.positive}
                  backgroundColor={palette.positiveSoft}
                />
              </View>

              <View style={styles.statRow}>
                <Text style={{ color: palette.textSecondary, fontSize: 13 }}>
                  {t.backup.summaryNew}
                </Text>
                <Text style={{ color: palette.positive, fontWeight: '700' }}>
                  +{inspection.summary.newCount}
                </Text>
              </View>
              <View style={styles.statRow}>
                <Text style={{ color: palette.textSecondary, fontSize: 13 }}>
                  {t.backup.summaryUpdate}
                </Text>
                <Text style={{ color: palette.warning, fontWeight: '700' }}>
                  {inspection.summary.updateOlderCount}
                </Text>
              </View>
              <View style={styles.statRow}>
                <Text style={{ color: palette.textSecondary, fontSize: 13 }}>
                  {t.backup.summarySkipped}
                </Text>
                <Text style={{ color: palette.textMuted, fontWeight: '700' }}>
                  {inspection.summary.skippedCount}
                </Text>
              </View>

              <Button
                palette={palette}
                title={t.backup.applyRestoreButton}
                icon="checkmark-done-outline"
                loading={restoring}
                onPress={() => void handleApplyRestore()}
                style={{ marginTop: AppSpacing.md }}
              />
            </View>
          ) : null}
        </Card>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
    marginBottom: AppSpacing.md,
  },
  jsonInput: {
    minHeight: 130,
    borderWidth: 1,
    borderRadius: AppRadius.md,
    padding: AppSpacing.md,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  box: {
    marginTop: AppSpacing.md,
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  previewBox: {
    marginTop: AppSpacing.md,
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  previewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: AppSpacing.sm,
  },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
});

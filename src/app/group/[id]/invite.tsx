import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Linking from 'expo-linking';
import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Share, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import {
  Badge,
  Button,
  Card,
  GradientHeroCard,
  ScreenContainer,
  useResponsiveLayout,
} from '@/components/ui/Primitives';
import type { GroupInviteRecord, GroupRecord } from '@/domain/types';
import { buildWebInviteUrl, buildWhatsAppInviteUrl } from '@/services/sharing/inviteLinks';
import { useApp } from '@/state/AppContext';
import { AppRadius, AppSpacing } from '@/theme/tokens';

export default function InviteAndQrScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repo, palette, t, syncState, syncNow, subscribeDataChanges, rotateInvite, revokeInvites, showToast } = useApp();
  const { width, stackButtons } = useResponsiveLayout();
  const qrSize = Math.min(200, Math.max(148, width - 136));

  const [group, setGroup] = useState<GroupRecord | null>(null);
  const [invites, setInvites] = useState<GroupInviteRecord[]>([]);
  const [hasPendingSync, setHasPendingSync] = useState(false);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    if (!id) return;
    const [g, inv, outbox] = await Promise.all([
      repo.getGroup(id),
      repo.listInvites(id),
      repo.listOutbox(['pending', 'in_flight', 'failed']),
    ]);
    setGroup(g);
    setInvites(inv);
    setHasPendingSync(outbox.some((o) => o.groupId === id));
  }, [id, repo]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
      void syncNow();
    }, [loadData, syncNow]),
  );

  useEffect(() => {
    return subscribeDataChanges(() => {
      void loadData();
    });
  }, [subscribeDataChanges, loadData]);

  const activeInvite = invites.find((i) => i.revokedAt === null) ?? null;
  const rawToken = activeInvite?.rawTokenLocal ?? null;
  const shareUrl = rawToken ? buildWebInviteUrl(rawToken) : null;

  const handleCopy = async () => {
    if (!shareUrl) return;
    await Clipboard.setStringAsync(shareUrl);
    setCopied(true);
    showToast(t.common.copied);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleWhatsApp = async () => {
    if (!shareUrl || !group) return;
    const prefix = t.invite.whatsappMessage.replace('{groupName}', group.name);
    const waUrl = buildWhatsAppInviteUrl(`${prefix}\n${shareUrl}`);
    await Linking.openURL(waUrl);
  };

  const handleNativeShare = async () => {
    if (!shareUrl || !group) return;
    const prefix = t.invite.whatsappMessage.replace('{groupName}', group.name);
    await Share.share({
      message: `${prefix}\n${shareUrl}`,
      url: shareUrl,
    });
  };

  const handleRotate = async () => {
    if (!id) return;
    setBusy(true);
    try {
      await rotateInvite(id);
      showToast('Fresh invite link generated!');
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    if (!id) return;
    setBusy(true);
    try {
      await revokeInvites(id);
      showToast('Invite links revoked');
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenContainer
      palette={palette}
      onRefresh={async () => {
        await syncNow();
        await loadData();
      }}>
      <View style={{ gap: AppSpacing.md }}>
        <GradientHeroCard palette={palette}>
          <View style={{ alignItems: 'center' }}>
            <Text style={styles.heroTitle}>{group?.name ?? t.invite.title}</Text>
            <Text style={styles.heroSubtitle}>{t.invite.subtitle}</Text>

            {shareUrl ? (
              <>
                <View style={styles.qrFrame}>
                  <QRCode value={shareUrl} size={qrSize} backgroundColor="#FFFFFF" color="#0C1814" />
                </View>
                <Badge
                  label={`Code ••${activeInvite?.codeHint ?? ''}`}
                  color="#FFFFFF"
                  backgroundColor="rgba(0,0,0,0.22)"
                />
                <View style={{ marginTop: 8 }}>
                  <Badge
                    label={
                      syncState.status === 'syncing'
                        ? t.invite.cloudSyncingBadge
                        : hasPendingSync || !syncState.isOnline
                          ? t.invite.cloudPendingBadge
                          : t.invite.cloudReadyBadge
                    }
                    color="#FFFFFF"
                    backgroundColor={
                      hasPendingSync || !syncState.isOnline
                        ? 'rgba(217, 119, 6, 0.9)'
                        : 'rgba(0,0,0,0.24)'
                    }
                  />
                </View>
                <Text
                  selectable
                  style={[
                    styles.urlPreview,
                    Platform.OS === 'web' ? ({ wordBreak: 'break-all' } as object) : null,
                  ]}>
                  {shareUrl}
                </Text>
                {hasPendingSync ? (
                  <Button
                    palette={palette}
                    title={t.common.syncNow}
                    icon="sync-outline"
                    variant="secondary"
                    onPress={() => void syncNow().then(loadData)}
                    style={{ marginTop: AppSpacing.md }}
                  />
                ) : null}
              </>
            ) : (
              <View style={styles.noticeBox}>
                <Text style={{ color: '#FFFFFF', fontSize: 13, textAlign: 'center', fontWeight: '600' }}>
                  {activeInvite ? t.invite.localTokenMissing : t.invite.revokedBanner}
                </Text>
              </View>
            )}
          </View>
        </GradientHeroCard>

        {shareUrl ? (
          <Card palette={palette} style={{ gap: AppSpacing.sm }}>
            <Button
              palette={palette}
              title={t.invite.shareWhatsapp}
              icon="logo-whatsapp"
              onPress={() => void handleWhatsApp()}
            />
            <View style={{ flexDirection: stackButtons ? 'column' : 'row', gap: AppSpacing.sm }}>
              <Button
                palette={palette}
                title={copied ? t.common.copied : t.invite.copyLink}
                icon="copy-outline"
                variant="secondary"
                onPress={() => void handleCopy()}
                style={stackButtons ? undefined : { flex: 1 }}
              />
              <Button
                palette={palette}
                title={t.invite.shareOther}
                icon="share-social-outline"
                variant="outline"
                onPress={() => void handleNativeShare()}
                style={stackButtons ? undefined : { flex: 1 }}
              />
            </View>
          </Card>
        ) : null}

        <Card palette={palette} style={{ gap: AppSpacing.sm }}>
          <Text style={{ color: palette.textMuted, fontSize: 12, lineHeight: 18 }}>
            {t.invite.expiresNote}
          </Text>
          <Button
            palette={palette}
            title={t.invite.rotateLink}
            icon="refresh-outline"
            variant="secondary"
            loading={busy}
            onPress={() => void handleRotate()}
          />
          {activeInvite ? (
            <Button
              palette={palette}
              title={t.invite.revokeAll}
              icon="shield-outline"
              variant="danger"
              loading={busy}
              onPress={() => void handleRevoke()}
            />
          ) : null}
        </Card>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 4,
    textAlign: 'center',
  },
  heroSubtitle: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: AppSpacing.lg,
  },
  qrFrame: {
    padding: 18,
    backgroundColor: '#FFFFFF',
    borderRadius: AppRadius.xl,
    marginBottom: AppSpacing.md,
  },
  urlPreview: {
    color: 'rgba(255,255,255,0.86)',
    fontSize: 11,
    marginTop: 10,
    textAlign: 'center',
    width: '100%',
  },
  noticeBox: {
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    backgroundColor: 'rgba(0,0,0,0.2)',
    width: '100%',
  },
});

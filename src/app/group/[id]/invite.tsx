import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Linking from 'expo-linking';
import React, { useCallback, useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { Badge, Button, Card, ScreenContainer } from '@/components/ui/Primitives';
import type { GroupInviteRecord, GroupRecord } from '@/domain/types';
import { buildWebInviteUrl, buildWhatsAppInviteUrl } from '@/services/sharing/inviteLinks';
import { useApp } from '@/state/AppContext';
import { AppRadius, AppSpacing } from '@/theme/tokens';

export default function InviteAndQrScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repo, palette, t, rotateInvite, revokeInvites } = useApp();

  const [group, setGroup] = useState<GroupRecord | null>(null);
  const [invites, setInvites] = useState<GroupInviteRecord[]>([]);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    if (!id) return;
    const [g, inv] = await Promise.all([repo.getGroup(id), repo.listInvites(id)]);
    setGroup(g);
    setInvites(inv);
  }, [id, repo]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  const activeInvite = invites.find((i) => i.revokedAt === null) ?? null;
  const rawToken = activeInvite?.rawTokenLocal ?? null;
  const shareUrl = rawToken ? buildWebInviteUrl(rawToken) : null;

  const handleCopy = async () => {
    if (!shareUrl) return;
    await Clipboard.setStringAsync(shareUrl);
    setCopied(true);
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
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenContainer palette={palette}>
      <View style={{ gap: AppSpacing.md }}>
        <Card palette={palette} style={{ alignItems: 'center' }}>
          <Text style={[styles.title, { color: palette.text }]}>
            {group?.name ?? t.invite.title}
          </Text>
          <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
            {t.invite.subtitle}
          </Text>

          {shareUrl ? (
            <>
              <View style={styles.qrFrame}>
                <QRCode value={shareUrl} size={200} backgroundColor="#FFFFFF" color="#0F172A" />
              </View>
              <Badge
                label={`Code ••${activeInvite?.codeHint ?? ''}`}
                color={palette.primary}
                backgroundColor={palette.primarySoft}
              />
              <Text
                selectable
                style={[styles.urlPreview, { color: palette.textSecondary }]}>
                {shareUrl}
              </Text>
            </>
          ) : (
            <View
              style={[
                styles.noticeBox,
                { backgroundColor: palette.warningSoft, borderColor: palette.warning },
              ]}>
              <Text style={{ color: palette.warning, fontSize: 13, textAlign: 'center' }}>
                {activeInvite ? t.invite.localTokenMissing : t.invite.revokedBanner}
              </Text>
            </View>
          )}
        </Card>

        {shareUrl ? (
          <Card palette={palette} style={{ gap: AppSpacing.sm }}>
            <Button
              palette={palette}
              title={t.invite.shareWhatsapp}
              icon="logo-whatsapp"
              onPress={() => void handleWhatsApp()}
            />
            <View style={{ flexDirection: 'row', gap: AppSpacing.sm }}>
              <Button
                palette={palette}
                title={copied ? t.common.copied : t.invite.copyLink}
                icon="copy-outline"
                variant="secondary"
                onPress={() => void handleCopy()}
                style={{ flex: 1 }}
              />
              <Button
                palette={palette}
                title={t.invite.shareOther}
                icon="share-social-outline"
                variant="outline"
                onPress={() => void handleNativeShare()}
                style={{ flex: 1 }}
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
  title: {
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 4,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: AppSpacing.lg,
  },
  qrFrame: {
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: AppRadius.lg,
    marginBottom: AppSpacing.md,
  },
  urlPreview: {
    fontSize: 11,
    marginTop: 8,
    textAlign: 'center',
  },
  noticeBox: {
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
    width: '100%',
  },
});

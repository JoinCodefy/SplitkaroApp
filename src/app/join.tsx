import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import {
  Badge,
  Button,
  Card,
  InputField,
  ScalePressable,
  ScreenContainer,
  useResponsiveLayout,
} from '@/components/ui/Primitives';
import { parseInviteTokenFromInput } from '@/services/sharing/inviteLinks';
import { useApp } from '@/state/AppContext';
import type { InvitePreviewResult } from '@/sync/remoteGateway';
import { AppRadius, AppSpacing } from '@/theme/tokens';

const NEW_MEMBER_CHOICE = '__new__';

export default function JoinGroupScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string; code?: string }>();
  const { palette, t, preferences, syncState, previewInviteToken, joinGroupByToken, showToast } =
    useApp();
  const { width, stackButtons } = useResponsiveLayout();

  const rawParamToken = Array.isArray(params.token)
    ? params.token[0]
    : params.token ?? (Array.isArray(params.code) ? params.code[0] : params.code);
  const initialToken = typeof rawParamToken === 'string' ? rawParamToken : '';

  const [displayName, setDisplayName] = useState(preferences.displayName);
  const [editedToken, setEditedToken] = useState<string | null>(null);
  const tokenInput = editedToken ?? initialToken;
  const parsedToken = parseInviteTokenFromInput(tokenInput);

  const [previewState, setPreviewState] = useState<{
    token: string;
    data: InvitePreviewResult | null;
  } | null>(null);
  const [failedPreviewToken, setFailedPreviewToken] = useState<string | null>(null);
  const [selectedChoice, setSelectedChoice] = useState<string>(NEW_MEMBER_CHOICE);

  const [scanning, setScanning] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const scanLockRef = useRef(false);

  const activePreview =
    parsedToken && previewState?.token === parsedToken ? previewState.data : null;
  const isCheckingPreview = Boolean(
    parsedToken &&
      syncState.isOnline &&
      previewState?.token !== parsedToken &&
      failedPreviewToken !== parsedToken &&
      !error,
  );

  useEffect(() => {
    if (!parsedToken || !syncState.isOnline) return;
    let active = true;
    const timer = setTimeout(() => {
      void previewInviteToken(parsedToken)
        .then((data) => {
          if (!active) return;
          setPreviewState({ token: parsedToken, data });
          setFailedPreviewToken(null);
          setError(null);
          if (data && data.claimableMembers.length > 0) {
            const prefName = preferences.displayName.trim().toLowerCase();
            const matched = prefName
              ? data.claimableMembers.find((m) => m.displayName.toLowerCase() === prefName)
              : undefined;
            setSelectedChoice(matched ? matched.id : data.claimableMembers[0].id);
          } else {
            setSelectedChoice(NEW_MEMBER_CHOICE);
          }
        })
        .catch((err) => {
          if (!active) return;
          setPreviewState(null);
          setFailedPreviewToken(parsedToken);
          const rawMsg = err instanceof Error ? err.message : t.common.error;
          const isNotFound = rawMsg.toLowerCase().includes('not found');
          setError(isNotFound ? `${rawMsg}\n\n${t.joinGroup.syncNeededHint}` : rawMsg);
        });
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    parsedToken,
    preferences.displayName,
    previewInviteToken,
    syncState.isOnline,
    t.common.error,
    t.joinGroup.syncNeededHint,
  ]);

  const claimableMembers = activePreview?.claimableMembers ?? [];
  const selectedClaimMember =
    selectedChoice !== NEW_MEMBER_CHOICE
      ? claimableMembers.find((m) => m.id === selectedChoice) ?? null
      : null;

  const handleToggleScan = async () => {
    setError(null);
    if (scanning) {
      scanLockRef.current = false;
      setScanning(false);
      return;
    }

    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        setError(t.joinGroup.cameraPermissionDenied);
        return;
      }
    }
    scanLockRef.current = false;
    setScanning(true);
  };

  const handleJoin = async (overrideToken?: string) => {
    setError(null);
    if (!syncState.isOnline) {
      scanLockRef.current = false;
      setError(t.joinGroup.requiresOnline);
      return;
    }

    const token = parseInviteTokenFromInput(overrideToken ?? tokenInput);
    if (!token) {
      scanLockRef.current = false;
      setError(t.joinGroup.invalidToken);
      return;
    }

    if (activePreview?.alreadyMember) {
      router.replace(`/group/${activePreview.group.id}`);
      return;
    }

    setJoining(true);
    try {
      const claimId = selectedClaimMember?.id;
      const resolvedName = claimId ? selectedClaimMember.displayName : displayName.trim() || 'Guest';
      const joined = await joinGroupByToken(token, resolvedName, claimId);
      showToast(t.joinGroup.successJoined);
      router.replace(`/group/${joined.group.id}`);
    } catch (err) {
      scanLockRef.current = false;
      const rawMsg = err instanceof Error ? err.message : t.common.error;
      const isNotFound = rawMsg.toLowerCase().includes('not found');
      setError(isNotFound ? `${rawMsg}\n\n${t.joinGroup.syncNeededHint}` : rawMsg);
    } finally {
      setJoining(false);
    }
  };

  const joinButtonLabel = activePreview?.alreadyMember
    ? t.joinGroup.openGroupButton
    : selectedClaimMember
      ? t.joinGroup.joinAsSelectedButton.replace('{name}', selectedClaimMember.displayName)
      : joining
        ? t.joinGroup.joiningNow
        : t.joinGroup.joinButton;

  return (
    <ScreenContainer palette={palette}>
      <View style={{ gap: AppSpacing.md }}>
        <Card palette={palette}>
          <Text style={[styles.title, { color: palette.text }]}>{t.joinGroup.title}</Text>
          <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
            {t.joinGroup.subtitle}
          </Text>

          {!syncState.isOnline ? (
            <View
              style={[
                styles.alertBox,
                { backgroundColor: palette.warningSoft, borderColor: palette.warning },
              ]}>
              <Ionicons name="cloud-offline-outline" size={18} color={palette.warning} />
              <Text style={{ color: palette.warning, fontSize: 12, flex: 1, fontWeight: '600' }}>
                {t.joinGroup.requiresOnline}
              </Text>
            </View>
          ) : null}

          {error ? (
            <View
              style={[
                styles.alertBox,
                { backgroundColor: palette.negativeSoft, borderColor: palette.negative },
              ]}>
              <Ionicons name="alert-circle-outline" size={18} color={palette.negative} />
              <Text style={{ color: palette.negative, fontSize: 12, flex: 1, fontWeight: '600' }}>
                {error}
              </Text>
            </View>
          ) : null}

          <InputField
            palette={palette}
            label={t.joinGroup.tokenLabel}
            placeholder={t.joinGroup.tokenPlaceholder}
            value={tokenInput}
            onChangeText={(txt) => {
              setError(null);
              setFailedPreviewToken(null);
              setEditedToken(txt);
            }}
            autoCapitalize="none"
            autoCorrect={false}
          />

          {isCheckingPreview ? (
            <View
              style={[
                styles.alertBox,
                { backgroundColor: palette.infoSoft, borderColor: palette.info },
              ]}>
              <ActivityIndicator size="small" color={palette.info} />
              <Text style={{ color: palette.info, fontSize: 12, fontWeight: '700', flex: 1 }}>
                {t.joinGroup.checkingInvite}
              </Text>
            </View>
          ) : null}

          {activePreview ? (
            <View
              style={[
                styles.previewCard,
                { backgroundColor: palette.primarySoft, borderColor: palette.primary },
              ]}>
              <View style={styles.previewHeader}>
                <Text style={{ color: palette.text, fontSize: 17, fontWeight: '800', flex: 1 }}>
                  {activePreview.group.name}
                </Text>
                <Badge
                  label={`${t.groupTypes[activePreview.group.type]} · ${activePreview.group.currency}`}
                  color={palette.primary}
                  backgroundColor={palette.surface}
                />
              </View>

              {activePreview.alreadyMember ? (
                <Text style={{ color: palette.primaryDark, fontSize: 13, fontWeight: '700' }}>
                  {t.joinGroup.alreadyMemberHint} ({activePreview.alreadyMember.displayName})
                </Text>
              ) : claimableMembers.length > 0 ? (
                <View style={{ marginTop: 6 }}>
                  <Text style={{ color: palette.text, fontSize: 14, fontWeight: '800' }}>
                    {t.joinGroup.pickYourSpotTitle}
                  </Text>
                  <Text
                    style={{
                      color: palette.textSecondary,
                      fontSize: 12,
                      lineHeight: 17,
                      marginTop: 2,
                      marginBottom: 10,
                    }}>
                    {t.joinGroup.pickYourSpotHint}
                  </Text>

                  <View style={styles.choicesWrap}>
                    {claimableMembers.map((m) => {
                      const active = selectedChoice === m.id;
                      return (
                        <ScalePressable
                          key={m.id}
                          onPress={() => setSelectedChoice(m.id)}
                          style={[
                            styles.choicePill,
                            {
                              backgroundColor: active ? palette.primary : palette.surface,
                              borderColor: active ? palette.primary : palette.borderStrong,
                            },
                          ]}>
                          <Ionicons
                            name={active ? 'checkmark-circle' : 'person-outline'}
                            size={16}
                            color={active ? palette.primaryText : palette.primary}
                          />
                          <Text
                            style={{
                              color: active ? palette.primaryText : palette.text,
                              fontWeight: '700',
                              fontSize: 13,
                            }}>
                            {activePreview.group.type === 'family' && m.memberCount > 1
                              ? `${m.displayName} (${m.memberCount})`
                              : m.displayName}
                          </Text>
                        </ScalePressable>
                      );
                    })}

                    <ScalePressable
                      onPress={() => setSelectedChoice(NEW_MEMBER_CHOICE)}
                      style={[
                        styles.choicePill,
                        {
                          backgroundColor:
                            selectedChoice === NEW_MEMBER_CHOICE
                              ? palette.primary
                              : palette.surface,
                          borderColor:
                            selectedChoice === NEW_MEMBER_CHOICE
                              ? palette.primary
                              : palette.borderStrong,
                        },
                      ]}>
                      <Ionicons
                        name="person-add-outline"
                        size={16}
                        color={
                          selectedChoice === NEW_MEMBER_CHOICE
                            ? palette.primaryText
                            : palette.textSecondary
                        }
                      />
                      <Text
                        style={{
                          color:
                            selectedChoice === NEW_MEMBER_CHOICE
                              ? palette.primaryText
                              : palette.textSecondary,
                          fontWeight: '700',
                          fontSize: 13,
                        }}>
                        {t.joinGroup.joinAsNewOption}
                      </Text>
                    </ScalePressable>
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}

          {!activePreview?.alreadyMember && selectedChoice === NEW_MEMBER_CHOICE ? (
            <InputField
              palette={palette}
              label={t.joinGroup.displayNameLabel}
              placeholder="e.g., Rohan"
              value={displayName}
              onChangeText={setDisplayName}
            />
          ) : null}

          <View style={[styles.btnGroup, stackButtons ? { flexDirection: 'column' } : null]}>
            <Button
              palette={palette}
              title={scanning ? t.joinGroup.stopScan : t.joinGroup.scanQr}
              icon={scanning ? 'close-circle-outline' : 'qr-code-outline'}
              variant="secondary"
              onPress={() => void handleToggleScan()}
              style={stackButtons ? undefined : { flex: 1 }}
            />
            <Button
              palette={palette}
              title={joinButtonLabel}
              icon={activePreview?.alreadyMember ? 'arrow-forward-outline' : 'enter-outline'}
              loading={joining}
              onPress={() => void handleJoin()}
              style={stackButtons ? undefined : { flex: 1 }}
            />
          </View>
        </Card>

        {scanning ? (
          <Card palette={palette} style={{ padding: 0, overflow: 'hidden' }}>
            <CameraView
              style={[
                styles.scanner,
                { height: Math.min(300, Math.max(220, Math.round(width * 0.72))) },
              ]}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onMountError={() => {
                scanLockRef.current = false;
                setScanning(false);
                setError(t.joinGroup.cameraScanError);
              }}
              onBarcodeScanned={(result) => {
                if (!result.data || scanLockRef.current) return;
                scanLockRef.current = true;
                setScanning(false);
                setError(null);
                setFailedPreviewToken(null);
                setEditedToken(result.data);
              }}
            />
          </Card>
        ) : null}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
    marginBottom: AppSpacing.md,
  },
  alertBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: AppSpacing.md,
    borderRadius: AppRadius.md,
    borderWidth: 1,
    marginBottom: AppSpacing.md,
  },
  previewCard: {
    borderRadius: AppRadius.md,
    borderWidth: 1,
    padding: AppSpacing.md,
    marginBottom: AppSpacing.md,
    gap: 8,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  choicesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  choicePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: AppRadius.full,
    borderWidth: 1,
  },
  btnGroup: {
    flexDirection: 'row',
    gap: AppSpacing.sm,
    marginTop: AppSpacing.xs,
  },
  scanner: {
    height: 300,
    width: '100%',
  },
});

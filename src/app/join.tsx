import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, Card, InputField, ScreenContainer, useResponsiveLayout } from '@/components/ui/Primitives';
import { parseInviteTokenFromInput } from '@/services/sharing/inviteLinks';
import { useApp } from '@/state/AppContext';
import { AppRadius, AppSpacing } from '@/theme/tokens';

export default function JoinGroupScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string; code?: string }>();
  const { palette, t, preferences, syncState, joinGroupByToken, showToast } = useApp();
  const { width, stackButtons } = useResponsiveLayout();

  const rawParamToken = Array.isArray(params.token)
    ? params.token[0]
    : params.token ?? (Array.isArray(params.code) ? params.code[0] : params.code);
  const initialToken = typeof rawParamToken === 'string' ? rawParamToken : '';

  const [displayName, setDisplayName] = useState(preferences.displayName);
  const [editedToken, setEditedToken] = useState<string | null>(null);
  const tokenInput = editedToken ?? initialToken;
  const [scanning, setScanning] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const scanLockRef = useRef(false);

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

    setJoining(true);
    try {
      const joined = await joinGroupByToken(token, displayName.trim() || 'Guest');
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
          ) : parseInviteTokenFromInput(tokenInput) && !scanning ? (
            <View
              style={[
                styles.alertBox,
                { backgroundColor: palette.positiveSoft, borderColor: palette.positive },
              ]}>
              <Ionicons name="checkmark-circle-outline" size={18} color={palette.positive} />
              <Text style={{ color: palette.positive, fontSize: 12, flex: 1, fontWeight: '700' }}>
                {joining ? t.joinGroup.joiningNow : t.joinGroup.joinButton} — {t.joinGroup.displayNameLabel}
              </Text>
            </View>
          ) : null}

          <InputField
            palette={palette}
            label={t.joinGroup.displayNameLabel}
            placeholder="e.g., Rohan"
            value={displayName}
            onChangeText={setDisplayName}
          />

          <InputField
            palette={palette}
            label={t.joinGroup.tokenLabel}
            placeholder={t.joinGroup.tokenPlaceholder}
            value={tokenInput}
            onChangeText={setEditedToken}
            autoCapitalize="none"
            autoCorrect={false}
          />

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
              title={joining ? t.joinGroup.joiningNow : t.joinGroup.joinButton}
              icon="enter-outline"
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
                setEditedToken(result.data);
                void handleJoin(result.data);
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

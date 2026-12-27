import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SyncStatusPill } from '@/components/SyncStatusPill';
import {
  Avatar,
  Badge,
  Button,
  Card,
  InputField,
  ScreenContainer,
  SegmentedControl,
  useResponsiveLayout,
} from '@/components/ui/Primitives';
import type { LanguageCode, ThemePreference } from '@/domain/types';
import { useApp } from '@/state/AppContext';
import { AppRadius, AppSpacing } from '@/theme/tokens';

export default function PersonalSettingsScreen() {
  const router = useRouter();
  const {
    palette,
    t,
    preferences,
    identity,
    syncState,
    supabaseConfigured,
    pushStatus,
    pushSyncedToCloud,
    enablePushNotifications,
    updateDisplayName,
    setLanguage,
    setThemePreference,
    linkEmail,
    syncNow,
    showToast,
  } = useApp();

  const [nameInput, setNameInput] = useState(preferences.displayName);
  const { stackButtons } = useResponsiveLayout();
  const [emailInput, setEmailInput] = useState(identity?.email ?? '');
  const [linkMsg, setLinkMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [linking, setLinking] = useState(false);

  const handleSaveName = async () => {
    await updateDisplayName(nameInput);
    showToast('Display name updated!');
  };

  const handleLinkEmail = async () => {
    setLinking(true);
    setLinkMsg(null);
    const res = await linkEmail(emailInput);
    setLinking(false);
    if (res.ok) {
      setLinkMsg({ ok: true, text: t.personalSettings.linkSuccess });
      showToast('Verification email sent!');
    } else {
      setLinkMsg({ ok: false, text: res.message });
    }
  };

  const themes: { id: ThemePreference; label: string }[] = [
    { id: 'system', label: t.personalSettings.themeSystem },
    { id: 'light', label: t.personalSettings.themeLight },
    { id: 'dark', label: t.personalSettings.themeDark },
  ];

  const langs: { id: LanguageCode; label: string }[] = [
    { id: 'en', label: 'English' },
    { id: 'hi', label: 'हिन्दी (Hindi)' },
  ];

  return (
    <ScreenContainer palette={palette} inTab onRefresh={syncNow}>
      <View style={{ gap: AppSpacing.md }}>
        <Card palette={palette}>
          <View style={styles.profileHeader}>
            <Avatar
              name={preferences.displayName || 'Guest'}
              palette={palette}
              size={52}
              highlighted
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: palette.text, fontSize: 18, fontWeight: '800' }}>
                {preferences.displayName || t.common.guest}
              </Text>
              <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 2 }}>
                {t.personalSettings.anonymousMode}
              </Text>
            </View>
          </View>

          <InputField
            palette={palette}
            label={t.personalSettings.displayName}
            placeholder="e.g., Priya Sharma"
            value={nameInput}
            onChangeText={setNameInput}
          />
          <Button
            palette={palette}
            title={t.personalSettings.saveName}
            icon="checkmark-circle-outline"
            onPress={() => void handleSaveName()}
          />
        </Card>

        <Card palette={palette}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>
            {t.personalSettings.preferencesSection}
          </Text>

          <Text style={[styles.subLabel, { color: palette.textSecondary }]}>
            {t.personalSettings.language}
          </Text>
          <SegmentedControl
            palette={palette}
            value={preferences.language}
            options={langs}
            onChange={(lang) => {
              void setLanguage(lang);
              showToast(lang === 'hi' ? 'भाषा: हिन्दी' : 'Language: English');
            }}
          />

          <Text
            style={[styles.subLabel, { color: palette.textSecondary, marginTop: AppSpacing.md }]}>
            {t.personalSettings.theme}
          </Text>
          <SegmentedControl
            palette={palette}
            value={preferences.theme}
            options={themes}
            onChange={(th) => void setThemePreference(th)}
          />
        </Card>

        <Card palette={palette}>
          <Text style={[styles.sectionTitle, { color: palette.text, marginBottom: 6 }]}>
            {t.personalSettings.notificationsTitle}
          </Text>
          <Text style={{ color: palette.textSecondary, fontSize: 13, lineHeight: 19, marginBottom: AppSpacing.md }}>
            {t.personalSettings.notificationsHint}
          </Text>
          {pushStatus === 'granted' ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Badge
                label={t.personalSettings.alertsEnabledBadge}
                color={palette.positive}
                backgroundColor={palette.positiveSoft}
              />
              {pushSyncedToCloud ? (
                <Badge
                  label={t.personalSettings.alertsSyncedBadge}
                  color={palette.primary}
                  backgroundColor={palette.primarySoft}
                />
              ) : null}
            </View>
          ) : pushStatus === 'denied' ? (
            <Badge
              label={t.personalSettings.alertsDeniedBadge}
              color={palette.warning}
              backgroundColor={palette.warningSoft}
            />
          ) : pushStatus === 'default' ? (
            <Button
              palette={palette}
              title={t.personalSettings.enableAlertsButton}
              icon="notifications-outline"
              variant="secondary"
              onPress={() => {
                void enablePushNotifications().then((res) => {
                  if (res === 'granted') {
                    showToast(t.personalSettings.alertsEnabledBadge);
                  }
                });
              }}
            />
          ) : null}
        </Card>

        <Card palette={palette}>
          <View style={styles.rowBetween}>
            <Text style={[styles.sectionTitle, { color: palette.text, marginBottom: 0 }]}>
              {t.personalSettings.guestIdentitySection}
            </Text>
            <Badge
              label={t.personalSettings.anonymousMode}
              color={palette.primary}
              backgroundColor={palette.primarySoft}
            />
          </View>

          <Text selectable style={{ color: palette.textMuted, fontSize: 12, marginTop: 8 }}>
            {t.personalSettings.userIdLabel}: {identity?.userId ?? '...'}
          </Text>

          <View
            style={[
              styles.warningBox,
              { backgroundColor: palette.warningSoft, borderColor: palette.warning },
            ]}>
            <Text style={{ color: palette.warning, fontSize: 12, lineHeight: 18 }}>
              {t.personalSettings.recoveryWarning}
            </Text>
          </View>

          {!supabaseConfigured ? (
            <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 8 }}>
              {t.personalSettings.supabaseNotConfigured}
            </Text>
          ) : (
            <View style={{ marginTop: AppSpacing.md }}>
              <Text style={[styles.subLabel, { color: palette.textSecondary }]}>
                {t.personalSettings.linkAccountTitle}
              </Text>
              <InputField
                palette={palette}
                placeholder={t.personalSettings.linkEmailPlaceholder}
                keyboardType="email-address"
                autoCapitalize="none"
                value={emailInput}
                onChangeText={setEmailInput}
              />
              {linkMsg ? (
                <Text
                  style={{
                    color: linkMsg.ok ? palette.positive : palette.negative,
                    fontSize: 12,
                    marginBottom: 8,
                    fontWeight: '600',
                  }}>
                  {linkMsg.text}
                </Text>
              ) : null}
              <Button
                palette={palette}
                title={t.personalSettings.linkEmailButton}
                variant="secondary"
                loading={linking}
                onPress={() => void handleLinkEmail()}
              />
            </View>
          )}
        </Card>

        <Card palette={palette}>
          <View style={styles.rowBetween}>
            <Text style={[styles.sectionTitle, { color: palette.text, marginBottom: 0 }]}>
              {t.personalSettings.syncSection}
            </Text>
            <SyncStatusPill />
          </View>

          <View style={styles.statRow}>
            <Text style={{ color: palette.textSecondary, fontSize: 13 }}>
              {t.personalSettings.outboxQueue}
            </Text>
            <Text style={{ color: palette.text, fontWeight: '700' }}>
              {syncState.pendingCount + syncState.failedCount}
            </Text>
          </View>
          <View style={styles.statRow}>
            <Text style={{ color: palette.textSecondary, fontSize: 13 }}>
              {t.personalSettings.conflictItems}
            </Text>
            <Text style={{ color: palette.text, fontWeight: '700' }}>
              {syncState.conflicts.length}
            </Text>
          </View>
          {syncState.lastError ? (
            <Text style={{ color: palette.negative, fontSize: 12, marginTop: 6 }}>
              {syncState.lastError}
            </Text>
          ) : null}

          <View
            style={{
              flexDirection: stackButtons ? 'column' : 'row',
              gap: 10,
              marginTop: AppSpacing.md,
            }}>
            <Button
              palette={palette}
              title={t.common.syncNow}
              icon="sync-outline"
              variant="outline"
              onPress={() => void syncNow()}
              style={stackButtons ? undefined : { flex: 1 }}
            />
            <Button
              palette={palette}
              title={t.personalSettings.backupShortcut}
              icon="cloud-download-outline"
              onPress={() => router.push('/backup')}
              style={stackButtons ? undefined : { flex: 1 }}
            />
          </View>
        </Card>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
    marginBottom: AppSpacing.md,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginBottom: AppSpacing.md,
    flexShrink: 1,
  },
  subLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  warningBox: {
    borderWidth: 1,
    borderRadius: AppRadius.md,
    padding: AppSpacing.md,
    marginTop: AppSpacing.md,
  },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
});

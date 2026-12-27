import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SyncStatusPill } from '@/components/SyncStatusPill';
import { Badge, Button, Card, InputField, ScreenContainer } from '@/components/ui/Primitives';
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
    updateDisplayName,
    setLanguage,
    setThemePreference,
    linkEmail,
    syncNow,
  } = useApp();

  const [nameInput, setNameInput] = useState(preferences.displayName);
  const [nameSaved, setNameSaved] = useState(false);
  const [emailInput, setEmailInput] = useState(identity?.email ?? '');
  const [linkMsg, setLinkMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [linking, setLinking] = useState(false);

  const handleSaveName = async () => {
    await updateDisplayName(nameInput);
    setNameSaved(true);
    setTimeout(() => setNameSaved(false), 2000);
  };

  const handleLinkEmail = async () => {
    setLinking(true);
    setLinkMsg(null);
    const res = await linkEmail(emailInput);
    setLinking(false);
    if (res.ok) {
      setLinkMsg({ ok: true, text: t.personalSettings.linkSuccess });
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
    <ScreenContainer palette={palette}>
      <View style={{ gap: AppSpacing.md }}>
        <Card palette={palette}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>
            {t.personalSettings.profileSection}
          </Text>
          <InputField
            palette={palette}
            label={t.personalSettings.displayName}
            placeholder="e.g., Priya Sharma"
            value={nameInput}
            onChangeText={setNameInput}
          />
          <Button
            palette={palette}
            title={nameSaved ? `✓ ${t.common.copied.replace('!', '')}` : t.personalSettings.saveName}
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
          <View style={styles.optionRow}>
            {langs.map((item) => {
              const active = preferences.language === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => void setLanguage(item.id)}
                  style={[
                    styles.optionChip,
                    {
                      backgroundColor: active ? palette.primary : palette.surfaceMuted,
                      borderColor: active ? palette.primary : palette.border,
                    },
                  ]}>
                  <Text
                    style={{
                      color: active ? palette.primaryText : palette.text,
                      fontWeight: '600',
                      fontSize: 13,
                    }}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text
            style={[styles.subLabel, { color: palette.textSecondary, marginTop: AppSpacing.md }]}>
            {t.personalSettings.theme}
          </Text>
          <View style={styles.optionRow}>
            {themes.map((item) => {
              const active = preferences.theme === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => void setThemePreference(item.id)}
                  style={[
                    styles.optionChip,
                    {
                      backgroundColor: active ? palette.primary : palette.surfaceMuted,
                      borderColor: active ? palette.primary : palette.border,
                    },
                  ]}>
                  <Text
                    style={{
                      color: active ? palette.primaryText : palette.text,
                      fontWeight: '600',
                      fontSize: 13,
                    }}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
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

          <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 8 }}>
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

          <View style={{ flexDirection: 'row', gap: 10, marginTop: AppSpacing.md }}>
            <Button
              palette={palette}
              title={t.common.syncNow}
              icon="sync-outline"
              variant="outline"
              onPress={() => void syncNow()}
              style={{ flex: 1 }}
            />
            <Button
              palette={palette}
              title={t.personalSettings.backupShortcut}
              icon="cloud-download-outline"
              onPress={() => router.push('/backup')}
              style={{ flex: 1 }}
            />
          </View>
        </Card>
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
  optionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  optionChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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

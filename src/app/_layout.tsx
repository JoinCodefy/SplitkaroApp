import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastOverlay } from '@/components/ToastOverlay';
import { AppProvider, useApp } from '@/state/AppContext';

void SplashScreen.preventAutoHideAsync().catch(() => {});

function RootNavigator() {
  const { ready, palette, t } = useApp();

  useEffect(() => {
    if (ready) {
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [ready]);

  if (!ready) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: palette.background,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
        }}>
        <ActivityIndicator size="large" color={palette.primary} />
        <Text style={{ color: palette.textSecondary, fontSize: 14, fontWeight: '600' }}>
          {t.appName}
        </Text>
      </View>
    );
  }

  const navTheme =
    palette.mode === 'dark'
      ? {
          ...DarkTheme,
          colors: {
            ...DarkTheme.colors,
            primary: palette.primary,
            background: palette.background,
            card: palette.surface,
            text: palette.text,
            border: palette.border,
          },
        }
      : {
          ...DefaultTheme,
          colors: {
            ...DefaultTheme.colors,
            primary: palette.primary,
            background: palette.background,
            card: palette.surface,
            text: palette.text,
            border: palette.border,
          },
        };

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={palette.mode === 'dark' ? 'light' : 'dark'} />
      <ToastOverlay />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: palette.surface },
          headerTintColor: palette.text,
          headerTitleStyle: { fontWeight: '800', fontSize: 17 },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: palette.background },
        }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="group/create" options={{ title: t.createGroup.title }} />
        <Stack.Screen name="join" options={{ title: t.joinGroup.title }} />
        <Stack.Screen name="backup" options={{ title: t.backup.title }} />
        <Stack.Screen name="group/[id]/index" options={{ title: t.appName }} />
        <Stack.Screen name="group/[id]/members" options={{ title: t.members.title }} />
        <Stack.Screen name="group/[id]/invite" options={{ title: t.invite.title }} />
        <Stack.Screen name="group/[id]/settle" options={{ title: t.settlements.title }} />
        <Stack.Screen name="group/[id]/activity" options={{ title: t.activity.groupTitle }} />
        <Stack.Screen name="group/[id]/settings" options={{ title: t.groupSettings.title }} />
        <Stack.Screen name="group/[id]/expense/add" options={{ title: t.expenseForm.addTitle }} />
        <Stack.Screen
          name="group/[id]/expense/[expenseId]/index"
          options={{ title: t.expenseDetail.title }}
        />
        <Stack.Screen
          name="group/[id]/expense/[expenseId]/edit"
          options={{ title: t.expenseForm.editTitle }}
        />
      </Stack>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <RootNavigator />
      </AppProvider>
    </SafeAreaProvider>
  );
}

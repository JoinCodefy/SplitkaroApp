import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { ActivityIndicator, Platform, Text, View } from 'react-native';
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
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const viewport = document.querySelector('meta[name="viewport"]');
    if (viewport) {
      viewport.setAttribute(
        'content',
        'width=device-width, initial-scale=1, viewport-fit=cover',
      );
    }
    if (!document.querySelector('link[rel="manifest"]')) {
      const link = document.createElement('link');
      link.rel = 'manifest';
      link.href = '/manifest.json';
      document.head.appendChild(link);
    }
    if (!document.querySelector('meta[name="apple-mobile-web-app-capable"]')) {
      const meta = document.createElement('meta');
      meta.name = 'apple-mobile-web-app-capable';
      meta.content = 'yes';
      document.head.appendChild(meta);
    }
    if (!document.getElementById('splitkaro-mobile-web')) {
      const style = document.createElement('style');
      style.id = 'splitkaro-mobile-web';
      style.textContent = `
        html, body, #root {
          height: 100%;
          height: 100dvh;
          max-width: 100%;
          overflow-x: hidden;
          overscroll-behavior-y: contain;
          -webkit-text-size-adjust: 100%;
        }
        * {
          box-sizing: border-box;
        }
        input, textarea, select {
          font-size: 16px;
        }
      `;
      document.head.appendChild(style);
    }
  }, []);

  return (
    <SafeAreaProvider>
      <AppProvider>
        <RootNavigator />
      </AppProvider>
    </SafeAreaProvider>
  );
}

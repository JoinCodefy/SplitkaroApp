import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '@/state/AppContext';
import { AppRadius, cardShadow } from '@/theme/tokens';

function TabIcon({
  name,
  focusedName,
  focused,
  color,
  softBg,
}: {
  name: keyof typeof Ionicons.glyphMap;
  focusedName: keyof typeof Ionicons.glyphMap;
  focused: boolean;
  color: string;
  softBg: string;
}) {
  return (
    <View
      style={{
        width: 52,
        height: 30,
        borderRadius: AppRadius.full,
        backgroundColor: focused ? softBg : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Ionicons name={focused ? focusedName : name} size={22} color={color} />
    </View>
  );
}

export default function TabsLayout() {
  const { palette, t } = useApp();
  const insets = useSafeAreaInsets();
  const tabBottomPad = Math.max(insets.bottom, 8);

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: palette.surface },
        headerTintColor: palette.text,
        headerTitleStyle: { fontWeight: '800', fontSize: 18 },
        headerShadowVisible: false,
        tabBarHideOnKeyboard: true,
        tabBarLabelPosition: 'below-icon',
        tabBarStyle: {
          backgroundColor: palette.surface,
          borderTopColor: palette.border,
          borderTopWidth: 1,
          height: 64 + tabBottomPad,
          paddingBottom: tabBottomPad,
          paddingTop: 4,
          ...(cardShadow(palette) as object),
        },
        tabBarItemStyle: {
          paddingVertical: 2,
          justifyContent: 'center',
        },
        tabBarIconStyle: {
          width: 56,
          height: 32,
          marginBottom: 2,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
        },
        tabBarActiveTintColor: palette.primary,
        tabBarInactiveTintColor: palette.textMuted,
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: t.tabs.home,
          headerShown: false,
          tabBarIcon: ({ color, focused }) => (
            <TabIcon
              name="wallet-outline"
              focusedName="wallet"
              focused={focused}
              color={String(color)}
              softBg={palette.primarySoft}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="activity"
        options={{
          title: t.tabs.activity,
          tabBarIcon: ({ color, focused }) => (
            <TabIcon
              name="time-outline"
              focusedName="time"
              focused={focused}
              color={String(color)}
              softBg={palette.primarySoft}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: t.tabs.settings,
          tabBarIcon: ({ color, focused }) => (
            <TabIcon
              name="settings-outline"
              focusedName="settings"
              focused={focused}
              color={String(color)}
              softBg={palette.primarySoft}
            />
          ),
        }}
      />
    </Tabs>
  );
}

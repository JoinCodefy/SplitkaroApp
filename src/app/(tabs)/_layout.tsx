import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { Platform, View } from 'react-native';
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
        paddingHorizontal: 14,
        paddingVertical: 4,
        borderRadius: AppRadius.full,
        backgroundColor: focused ? softBg : 'transparent',
      }}>
      <Ionicons name={focused ? focusedName : name} size={21} color={color} />
    </View>
  );
}

export default function TabsLayout() {
  const { palette, t } = useApp();

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: palette.surface },
        headerTintColor: palette.text,
        headerTitleStyle: { fontWeight: '800', fontSize: 18 },
        headerShadowVisible: false,
        tabBarStyle: {
          backgroundColor: palette.surface,
          borderTopColor: palette.border,
          borderTopWidth: 1,
          height: Platform.OS === 'ios' ? 76 : 66,
          paddingBottom: Platform.OS === 'ios' ? 16 : 8,
          paddingTop: 6,
          ...(cardShadow(palette) as object),
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
          marginTop: 2,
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

import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

export function getInviteBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'https://splitkaro.app';
}

export function buildWebInviteUrl(rawToken: string): string {
  return `${getInviteBaseUrl()}/join?token=${encodeURIComponent(rawToken)}`;
}

export function buildDeepInviteUrl(rawToken: string): string {
  return Linking.createURL('join', { queryParams: { token: rawToken } });
}

export function parseInviteTokenFromInput(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Direct raw token (e.g. sk_...)
  if (!trimmed.includes('://') && !trimmed.includes('?') && trimmed.length >= 12) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    const tokenParam = parsed.searchParams.get('token') ?? parsed.searchParams.get('code');
    if (tokenParam && tokenParam.trim().length >= 12) {
      return tokenParam.trim();
    }
  } catch {
    // Try manual regex fallback for custom scheme strings
    const match = trimmed.match(/[?&](?:token|code)=([^&\s]+)/i);
    if (match?.[1]) {
      return decodeURIComponent(match[1]).trim();
    }
  }

  return null;
}

export function buildWhatsAppInviteUrl(messageText: string): string {
  return `https://wa.me/?text=${encodeURIComponent(messageText)}`;
}

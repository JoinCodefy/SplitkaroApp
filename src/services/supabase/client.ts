import { createClient, type SupabaseClient, type SupportedStorage } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const CHUNK_SIZE = 1800;

function sanitizeSecureStoreKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9._-]/g, '_');
}

const nativeChunkedSecureStorage: SupportedStorage = {
  async getItem(rawKey: string): Promise<string | null> {
    const key = sanitizeSecureStoreKey(rawKey);
    const countStr = await SecureStore.getItemAsync(`${key}.chunks`);
    if (!countStr) {
      return await SecureStore.getItemAsync(key);
    }
    const count = Number.parseInt(countStr, 10);
    if (!Number.isFinite(count) || count <= 0) return null;
    const parts: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const part = await SecureStore.getItemAsync(`${key}.${i}`);
      if (part === null) return null;
      parts.push(part);
    }
    return parts.join('');
  },
  async setItem(rawKey: string, value: string): Promise<void> {
    const key = sanitizeSecureStoreKey(rawKey);
    const prevCountStr = await SecureStore.getItemAsync(`${key}.chunks`);
    const prevCount = prevCountStr ? Number.parseInt(prevCountStr, 10) : 0;

    if (value.length <= CHUNK_SIZE) {
      await SecureStore.setItemAsync(key, value);
      if (prevCount > 0) {
        await SecureStore.deleteItemAsync(`${key}.chunks`);
        for (let i = 0; i < prevCount; i += 1) {
          await SecureStore.deleteItemAsync(`${key}.${i}`);
        }
      }
      return;
    }

    const totalChunks = Math.ceil(value.length / CHUNK_SIZE);
    for (let i = 0; i < totalChunks; i += 1) {
      const chunk = value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      await SecureStore.setItemAsync(`${key}.${i}`, chunk);
    }
    await SecureStore.setItemAsync(`${key}.chunks`, String(totalChunks));
    await SecureStore.deleteItemAsync(key);

    for (let i = totalChunks; i < prevCount; i += 1) {
      await SecureStore.deleteItemAsync(`${key}.${i}`);
    }
  },
  async removeItem(rawKey: string): Promise<void> {
    const key = sanitizeSecureStoreKey(rawKey);
    const countStr = await SecureStore.getItemAsync(`${key}.chunks`);
    await SecureStore.deleteItemAsync(key);
    if (countStr) {
      const count = Number.parseInt(countStr, 10);
      await SecureStore.deleteItemAsync(`${key}.chunks`);
      for (let i = 0; i < count; i += 1) {
        await SecureStore.deleteItemAsync(`${key}.${i}`);
      }
    }
  },
};

const webStorage: SupportedStorage = {
  getItem(key: string): string | null {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  },
  setItem(key: string, value: string): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, value);
  },
  removeItem(key: string): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(key);
  },
};

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
const SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  '';

export function isSupabaseConfigured(): boolean {
  return (
    SUPABASE_URL.startsWith('https://') &&
    SUPABASE_ANON_KEY.length > 20 &&
    !SUPABASE_URL.includes('your-project-ref')
  );
}

let clientInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) {
    return null;
  }

  if (!clientInstance) {
    clientInstance = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        storage: Platform.OS === 'web' ? webStorage : nativeChunkedSecureStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: Platform.OS === 'web',
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
  }

  return clientInstance;
}

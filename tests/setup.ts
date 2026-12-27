import 'fake-indexeddb/auto';
import { vi } from 'vitest';

// Mock expo-crypto with Web Crypto API (supported natively in Node 22+)
vi.mock('expo-crypto', () => {
  return {
    CryptoDigestAlgorithm: {
      SHA256: 'SHA-256',
    },
    randomUUID: () => globalThis.crypto.randomUUID(),
    getRandomBytes: (byteCount: number) => {
      const bytes = new Uint8Array(byteCount);
      globalThis.crypto.getRandomValues(bytes);
      return bytes;
    },
    digestStringAsync: async (_algo: string, data: string) => {
      const encoded = new TextEncoder().encode(data);
      const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    },
  };
});

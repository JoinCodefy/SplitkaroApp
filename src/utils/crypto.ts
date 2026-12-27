import * as Crypto from 'expo-crypto';

function fallbackUuid(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function generateUuid(): string {
  try {
    if (typeof Crypto.randomUUID === 'function') {
      return Crypto.randomUUID();
    }
  } catch {
    // Fallback below when running in plain JS/test environments
  }
  return fallbackUuid();
}

export async function sha256Hex(input: string): Promise<string> {
  try {
    if (typeof Crypto.digestStringAsync === 'function') {
      return await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, input);
    }
  } catch {
    // Fallback to Web Crypto subtle digest
  }

  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  throw new Error('SHA-256 cryptographic digest unavailable in this runtime.');
}

function bytesToUrlSafeToken(bytes: Uint8Array): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_';
  let token = 'sk_';
  for (let i = 0; i < bytes.length; i += 1) {
    token += alphabet[bytes[i] % alphabet.length];
  }
  return token;
}

export async function generateInviteTokenPair(): Promise<{
  rawToken: string;
  tokenHash: string;
  codeHint: string;
}> {
  let bytes: Uint8Array;
  try {
    bytes = Crypto.getRandomBytes(24);
  } catch {
    const ab = new ArrayBuffer(24);
    const view = new Uint8Array(ab);
    if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
      globalThis.crypto.getRandomValues(view);
      bytes = view;
    } else {
      throw new Error('Secure random byte generator unavailable.');
    }
  }

  const rawToken = bytesToUrlSafeToken(bytes);
  const tokenHash = await sha256Hex(rawToken);
  const codeHint = rawToken.slice(-6).toUpperCase();
  return { rawToken, tokenHash, codeHint };
}

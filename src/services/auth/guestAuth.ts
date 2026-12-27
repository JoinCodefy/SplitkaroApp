import type { LocalRepository } from '@/db/repository';
import type { GuestIdentity } from '@/domain/types';
import { getSupabaseClient, isSupabaseConfigured } from '@/services/supabase/client';
import { generateUuid } from '@/utils/crypto';

const GUEST_IDENTITY_KEY = 'guest_identity_v1';

export interface GuestAuthResult {
  identity: GuestIdentity;
  source: 'supabase_session' | 'supabase_anonymous_new' | 'local_offline_guest';
  previousLocalUserId: string | null;
}

async function loadStoredGuestIdentity(repo: LocalRepository): Promise<GuestIdentity | null> {
  const raw = await repo.getMetadata(GUEST_IDENTITY_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as GuestIdentity;
  } catch {
    return null;
  }
}

async function saveStoredGuestIdentity(
  repo: LocalRepository,
  identity: GuestIdentity,
): Promise<void> {
  await repo.setMetadata(GUEST_IDENTITY_KEY, JSON.stringify(identity));
}

/**
 * Ensures a persistent guest identity on first launch without showing any login/signup wall.
 * Uses Supabase Anonymous Authentication when configured & reachable, and falls back seamlessly
 * to a persistent local UUID when offline.
 */
export async function ensureGuestSession(repo: LocalRepository): Promise<GuestAuthResult> {
  const stored = await loadStoredGuestIdentity(repo);
  const supabase = getSupabaseClient();

  if (supabase) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData.session?.user) {
        const u = sessionData.session.user;
        const identity: GuestIdentity = {
          userId: u.id,
          isAnonymous: Boolean(u.is_anonymous ?? !u.email),
          email: u.email ?? null,
          createdAt: u.created_at ?? new Date().toISOString(),
        };
        const previousLocalUserId =
          stored && stored.userId !== identity.userId ? stored.userId : null;
        await saveStoredGuestIdentity(repo, identity);
        return { identity, source: 'supabase_session', previousLocalUserId };
      }

      const { data: anonData, error: anonError } = await supabase.auth.signInAnonymously();
      if (!anonError && anonData.user) {
        const u = anonData.user;
        const identity: GuestIdentity = {
          userId: u.id,
          isAnonymous: true,
          email: u.email ?? null,
          createdAt: u.created_at ?? new Date().toISOString(),
        };
        const previousLocalUserId =
          stored && stored.userId !== identity.userId ? stored.userId : null;
        await saveStoredGuestIdentity(repo, identity);
        return { identity, source: 'supabase_anonymous_new', previousLocalUserId };
      }
    } catch {
      // Network offline or transient error: keep offline guest session working uninterrupted
    }
  }

  if (stored) {
    return { identity: stored, source: 'local_offline_guest', previousLocalUserId: null };
  }

  const localIdentity: GuestIdentity = {
    userId: generateUuid(),
    isAnonymous: true,
    email: null,
    createdAt: new Date().toISOString(),
  };
  await saveStoredGuestIdentity(repo, localIdentity);
  return { identity: localIdentity, source: 'local_offline_guest', previousLocalUserId: null };
}

export async function linkEmailToGuestAccount(
  email: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      message: 'Supabase is not configured in this environment.',
    };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { ok: false, message: 'Supabase client unavailable.' };
  }

  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, message: 'Please enter a valid email address.' };
  }

  const { error } = await supabase.auth.updateUser({ email: cleanEmail });
  if (error) {
    return { ok: false, message: error.message };
  }
  return { ok: true };
}

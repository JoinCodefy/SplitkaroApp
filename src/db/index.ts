import { DexieRepository } from './dexie/DexieRepository';
import type { LocalRepository } from './repository';

// Default TypeScript fallback (Expo Metro resolves .native.ts on iOS/Android and .web.ts on Web)
let cachedRepo: LocalRepository | null = null;

export function getLocalRepository(): LocalRepository {
  if (!cachedRepo) {
    cachedRepo = new DexieRepository('splitkaro_db');
  }
  return cachedRepo;
}

export * from './repository';

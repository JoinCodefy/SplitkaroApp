import { DexieRepository } from './dexie/DexieRepository';
import type { LocalRepository } from './repository';

let cachedRepo: LocalRepository | null = null;

export function getLocalRepository(): LocalRepository {
  if (!cachedRepo) {
    cachedRepo = new DexieRepository('splitkaro_db');
  }
  return cachedRepo;
}

import { InMemoryRepository } from './memory/InMemoryRepository';
import type { LocalRepository } from './repository';

// TypeScript base module; Expo Metro resolves getLocalRepository.native.ts on iOS/Android
// and getLocalRepository.web.ts on Web.
let cachedRepo: LocalRepository | null = null;

export function getLocalRepository(): LocalRepository {
  if (!cachedRepo) {
    cachedRepo = new InMemoryRepository();
  }
  return cachedRepo;
}

import type { SafeSiteDatabase } from '@/types';
import { createSeedDatabase, SEED_SCHEMA_VERSION } from '@/mock/seedData';
import { mediaRepository } from './mediaRepository';

const STORAGE_KEY = 'safesite_db_v1';
const SESSION_KEY = 'safesite_session_v1';

export interface SessionState {
  activeRole: 'ADMIN' | 'EHS_OFFICER' | 'CONTRACTOR' | 'MANAGER';
  activeSiteId: string;
  activeZoneId: string; // 'ALL' or specific zone id
  activeContractorId: string;
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export const storageRepository = {
  readDatabase(): SafeSiteDatabase {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedDatabase();
      this.writeDatabase(seed);
      return deepClone(seed);
    }
    try {
      const parsed = JSON.parse(raw) as SafeSiteDatabase;
      if (!parsed || parsed.schemaVersion !== SEED_SCHEMA_VERSION) {
        const seed = createSeedDatabase();
        this.writeDatabase(seed);
        return deepClone(seed);
      }
      return deepClone(parsed);
    } catch {
      const seed = createSeedDatabase();
      this.writeDatabase(seed);
      return deepClone(seed);
    }
  },

  writeDatabase(db: SafeSiteDatabase): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  },

  async resetDatabase(): Promise<SafeSiteDatabase> {
    await mediaRepository.clearAll();
    const seed = createSeedDatabase();
    this.writeDatabase(seed);
    return deepClone(seed);
  },

  readSession(): SessionState | null {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as SessionState;
    } catch {
      return null;
    }
  },

  writeSession(session: SessionState): void {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  },
};

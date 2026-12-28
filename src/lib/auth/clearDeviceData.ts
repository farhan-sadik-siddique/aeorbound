import { createIndexedDbSearchStorage } from '../../features/search/indexStore';
import { clearLocalToneScores } from '../../features/insights/sentimentStore';
import { activeKeySession } from '../crypto/keyStore';
import { sharedOnDeviceModels } from '../ml/workerManager';
import { clearOfflineDb } from '../offline/offlineDb';
import { unsubscribeCurrentDevice } from '../push/pushClient';

const PRIVATE_LOCAL_STORAGE_PREFIXES = [
  'aeorbound_ml_optin_',
  'aeorbound_safety_num_',
] as const;

export interface ClearDeviceDataDeps {
  clearSearchIndex: () => Promise<void>;
  clearToneScores: () => Promise<void>;
  clearOfflineStore: () => Promise<void>;
  unloadMlWorker: () => Promise<void>;
  lockE2eeSession: () => Promise<void> | void;
  unsubscribePush?: () => Promise<void>;
  clearPrivateStorage: () => Promise<void> | void;
}

export function clearPrivateLocalStorage(): void {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return;
    const keysToRemove: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (!key) continue;
      if (PRIVATE_LOCAL_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      storage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors in restricted or private browser modes.
  }
}

const DEFAULT_DEPS: ClearDeviceDataDeps = {
  clearSearchIndex: () => createIndexedDbSearchStorage().clear(),
  clearToneScores: () => clearLocalToneScores(),
  clearOfflineStore: () => clearOfflineDb(),
  unloadMlWorker: () => sharedOnDeviceModels.unload(),
  lockE2eeSession: () => activeKeySession.lock(),
  unsubscribePush: () => unsubscribeCurrentDevice(),
  clearPrivateStorage: () => clearPrivateLocalStorage(),
};

/**
 * Clears private on-device data when a user signs out or their session expires.
 * Uses Promise.allSettled so a failure in one store never blocks the others,
 * and is safe to invoke repeatedly (for example manual sign-out followed by
 * the SIGNED_OUT auth state event). Public Hugging Face model weights in
 * Cache Storage are intentionally left intact and removable in ModelCacheCard.
 */
export async function clearDeviceData(
  deps: ClearDeviceDataDeps = DEFAULT_DEPS
): Promise<PromiseSettledResult<void>[]> {
  return Promise.allSettled([
    Promise.resolve().then(() => deps.clearSearchIndex()),
    Promise.resolve().then(() => deps.clearToneScores()),
    Promise.resolve().then(() => deps.clearOfflineStore()),
    Promise.resolve().then(() => deps.unloadMlWorker()),
    Promise.resolve().then(() => deps.lockE2eeSession()),
    Promise.resolve().then(() => deps.unsubscribePush?.()),
    Promise.resolve().then(() => deps.clearPrivateStorage()),
  ]);
}

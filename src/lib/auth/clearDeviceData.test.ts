import { describe, expect, it, vi } from 'vitest';
import { clearDeviceData, clearPrivateLocalStorage } from './clearDeviceData';

describe('clearDeviceData', () => {
  it('clears search index, tone scores, offline store, ML worker, E2EE session, push subscription, and private storage keys', async () => {
    const clearSearchIndex = vi.fn().mockResolvedValue(undefined);
    const clearToneScores = vi.fn().mockResolvedValue(undefined);
    const clearOfflineStore = vi.fn().mockResolvedValue(undefined);
    const unloadMlWorker = vi.fn().mockResolvedValue(undefined);
    const lockE2eeSession = vi.fn();
    const unsubscribePush = vi.fn().mockResolvedValue(undefined);
    const clearPrivateStorage = vi.fn();

    const results = await clearDeviceData({
      clearSearchIndex,
      clearToneScores,
      clearOfflineStore,
      unloadMlWorker,
      lockE2eeSession,
      unsubscribePush,
      clearPrivateStorage,
    });

    expect(clearSearchIndex).toHaveBeenCalledTimes(1);
    expect(clearToneScores).toHaveBeenCalledTimes(1);
    expect(clearOfflineStore).toHaveBeenCalledTimes(1);
    expect(unloadMlWorker).toHaveBeenCalledTimes(1);
    expect(lockE2eeSession).toHaveBeenCalledTimes(1);
    expect(unsubscribePush).toHaveBeenCalledTimes(1);
    expect(clearPrivateStorage).toHaveBeenCalledTimes(1);
    expect(results.every((r) => r.status === 'fulfilled')).toBe(true);
  });

  it('continues clearing all remaining stores when one store fails', async () => {
    const clearSearchIndex = vi.fn().mockRejectedValue(new Error('IDB blocked'));
    const clearToneScores = vi.fn().mockResolvedValue(undefined);
    const clearOfflineStore = vi.fn().mockResolvedValue(undefined);
    const unloadMlWorker = vi.fn().mockRejectedValue(new Error('Worker already dead'));
    const lockE2eeSession = vi.fn();
    const unsubscribePush = vi.fn().mockResolvedValue(undefined);
    const clearPrivateStorage = vi.fn();

    const results = await clearDeviceData({
      clearSearchIndex,
      clearToneScores,
      clearOfflineStore,
      unloadMlWorker,
      lockE2eeSession,
      unsubscribePush,
      clearPrivateStorage,
    });

    expect(clearSearchIndex).toHaveBeenCalledTimes(1);
    expect(clearToneScores).toHaveBeenCalledTimes(1);
    expect(clearOfflineStore).toHaveBeenCalledTimes(1);
    expect(unloadMlWorker).toHaveBeenCalledTimes(1);
    expect(lockE2eeSession).toHaveBeenCalledTimes(1);
    expect(unsubscribePush).toHaveBeenCalledTimes(1);
    expect(clearPrivateStorage).toHaveBeenCalledTimes(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(2);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
  });

  it('is idempotent when invoked twice in a row (manual sign-out plus SIGNED_OUT event)', async () => {
    const clearSearchIndex = vi.fn().mockResolvedValue(undefined);
    const clearToneScores = vi.fn().mockResolvedValue(undefined);
    const clearOfflineStore = vi.fn().mockResolvedValue(undefined);
    const unloadMlWorker = vi.fn().mockResolvedValue(undefined);
    const lockE2eeSession = vi.fn();
    const unsubscribePush = vi.fn().mockResolvedValue(undefined);
    const clearPrivateStorage = vi.fn();
    const deps = {
      clearSearchIndex,
      clearToneScores,
      clearOfflineStore,
      unloadMlWorker,
      lockE2eeSession,
      unsubscribePush,
      clearPrivateStorage,
    };

    await clearDeviceData(deps);
    await clearDeviceData(deps);

    expect(clearSearchIndex).toHaveBeenCalledTimes(2);
    expect(clearToneScores).toHaveBeenCalledTimes(2);
    expect(clearOfflineStore).toHaveBeenCalledTimes(2);
    expect(unloadMlWorker).toHaveBeenCalledTimes(2);
    expect(lockE2eeSession).toHaveBeenCalledTimes(2);
    expect(unsubscribePush).toHaveBeenCalledTimes(2);
    expect(clearPrivateStorage).toHaveBeenCalledTimes(2);
  });

  it('removes aeorbound_ml_optin_ and aeorbound_safety_num_ keys while keeping theme preferences', () => {
    const store = new Map<string, string>([
      ['aeorbound_ml_optin_cycle_forecast', 'true'],
      ['aeorbound_safety_num_couple1_partner1', 'ABCD 1234 EF56 7890 1234'],
      ['aeorbound_theme', 'nocturne'],
    ]);
    const mockStorage = {
      get length() {
        return store.size;
      },
      key(index: number) {
        return Array.from(store.keys())[index] ?? null;
      },
      removeItem(key: string) {
        store.delete(key);
      },
    };
    vi.stubGlobal('localStorage', mockStorage);
    try {
      clearPrivateLocalStorage();
      expect(store.has('aeorbound_ml_optin_cycle_forecast')).toBe(false);
      expect(store.has('aeorbound_safety_num_couple1_partner1')).toBe(false);
      expect(store.get('aeorbound_theme')).toBe('nocturne');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

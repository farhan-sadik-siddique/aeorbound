import { describe, expect, it, vi } from 'vitest';
import { clearDeviceData } from './clearDeviceData';

describe('clearDeviceData', () => {
  it('clears search index, tone scores, offline store, ML worker, and private storage keys', async () => {
    const clearSearchIndex = vi.fn().mockResolvedValue(undefined);
    const clearToneScores = vi.fn().mockResolvedValue(undefined);
    const clearOfflineStore = vi.fn().mockResolvedValue(undefined);
    const unloadMlWorker = vi.fn().mockResolvedValue(undefined);
    const clearPrivateStorage = vi.fn();

    const results = await clearDeviceData({
      clearSearchIndex,
      clearToneScores,
      clearOfflineStore,
      unloadMlWorker,
      clearPrivateStorage,
    });

    expect(clearSearchIndex).toHaveBeenCalledTimes(1);
    expect(clearToneScores).toHaveBeenCalledTimes(1);
    expect(clearOfflineStore).toHaveBeenCalledTimes(1);
    expect(unloadMlWorker).toHaveBeenCalledTimes(1);
    expect(clearPrivateStorage).toHaveBeenCalledTimes(1);
    expect(results.every((r) => r.status === 'fulfilled')).toBe(true);
  });

  it('continues clearing all remaining stores when one store fails', async () => {
    const clearSearchIndex = vi.fn().mockRejectedValue(new Error('IDB blocked'));
    const clearToneScores = vi.fn().mockResolvedValue(undefined);
    const clearOfflineStore = vi.fn().mockResolvedValue(undefined);
    const unloadMlWorker = vi.fn().mockRejectedValue(new Error('Worker already dead'));
    const clearPrivateStorage = vi.fn();

    const results = await clearDeviceData({
      clearSearchIndex,
      clearToneScores,
      clearOfflineStore,
      unloadMlWorker,
      clearPrivateStorage,
    });

    expect(clearSearchIndex).toHaveBeenCalledTimes(1);
    expect(clearToneScores).toHaveBeenCalledTimes(1);
    expect(clearOfflineStore).toHaveBeenCalledTimes(1);
    expect(unloadMlWorker).toHaveBeenCalledTimes(1);
    expect(clearPrivateStorage).toHaveBeenCalledTimes(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(2);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
  });

  it('is idempotent when invoked twice in a row (manual sign-out plus SIGNED_OUT event)', async () => {
    const clearSearchIndex = vi.fn().mockResolvedValue(undefined);
    const clearToneScores = vi.fn().mockResolvedValue(undefined);
    const clearOfflineStore = vi.fn().mockResolvedValue(undefined);
    const unloadMlWorker = vi.fn().mockResolvedValue(undefined);
    const clearPrivateStorage = vi.fn();
    const deps = {
      clearSearchIndex,
      clearToneScores,
      clearOfflineStore,
      unloadMlWorker,
      clearPrivateStorage,
    };

    await clearDeviceData(deps);
    await clearDeviceData(deps);

    expect(clearSearchIndex).toHaveBeenCalledTimes(2);
    expect(clearToneScores).toHaveBeenCalledTimes(2);
    expect(clearOfflineStore).toHaveBeenCalledTimes(2);
    expect(unloadMlWorker).toHaveBeenCalledTimes(2);
    expect(clearPrivateStorage).toHaveBeenCalledTimes(2);
  });
});

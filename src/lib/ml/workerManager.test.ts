import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EMBEDDING_MODEL_ID,
  EMBEDDING_DIMENSION,
  OnDeviceModelManager,
} from './workerManager';

describe('OnDeviceModelManager', () => {
  it('exposes expected default multilingual-e5-small configuration', () => {
    expect(DEFAULT_EMBEDDING_MODEL_ID).toBe('Xenova/multilingual-e5-small');
    expect(EMBEDDING_DIMENSION).toBe(384);
  });

  it('fails gracefully when Web Workers are unavailable and records diagnostics', async () => {
    const manager = new OnDeviceModelManager();
    await expect(manager.embedTexts(['query: hello'])).rejects.toThrow();
    await manager.unload();
    expect(manager.getDiagnostics().activeModelKind).toBeNull();
  });

  it('supports cancel without throwing when idle', () => {
    const manager = new OnDeviceModelManager();
    expect(() => manager.cancel()).not.toThrow();
    expect(manager.getDiagnostics().activeModelId).toBeNull();
  });
});

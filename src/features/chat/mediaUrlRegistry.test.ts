import { describe, expect, it, vi } from 'vitest';
import { MediaUrlRegistry } from './mediaUrlRegistry';

describe('MediaUrlRegistry deterministic blob URL cleanup', () => {
  it('revokes replaced URLs, explicit close URLs, expired TTL URLs, and all on unmount', () => {
    let seq = 0;
    const api = {
      createObjectURL: vi.fn(() => `blob:aeorbound/${++seq}`),
      revokeObjectURL: vi.fn(),
    };
    const registry = new MediaUrlRegistry(api);

    const url1 = registry.register('img-1', new Blob(['a']), 1000);
    expect(url1).toBe('blob:aeorbound/1');
    expect(registry.size).toBe(1);

    // Replacing same id revokes previous object URL immediately.
    const url1Next = registry.register('img-1', new Blob(['b']), 2000);
    expect(url1Next).toBe('blob:aeorbound/2');
    expect(api.revokeObjectURL).toHaveBeenCalledWith('blob:aeorbound/1');

    registry.register('img-expired', new Blob(['c']), 500);
    registry.register('img-live', new Blob(['d']), 9000);
    expect(registry.size).toBe(3);

    // TTL expiry sweep revokes only expired entries.
    const expired = registry.revokeExpired(1000);
    expect(expired).toEqual(['img-expired']);
    expect(api.revokeObjectURL).toHaveBeenCalledWith('blob:aeorbound/3');
    expect(registry.size).toBe(2);

    // Explicit lightbox close revokes that item's URL.
    expect(registry.revoke('img-1')).toBe(true);
    expect(api.revokeObjectURL).toHaveBeenCalledWith('blob:aeorbound/2');
    expect(registry.revoke('missing')).toBe(false);

    // Unmount cleanup revokes all remaining URLs.
    expect(registry.revokeAll()).toBe(1);
    expect(api.revokeObjectURL).toHaveBeenCalledWith('blob:aeorbound/4');
    expect(registry.size).toBe(0);
  });
});

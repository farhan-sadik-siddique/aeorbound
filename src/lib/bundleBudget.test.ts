import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const DIST_DIR = path.resolve(__dirname, '../../dist');
const ASSETS_DIR = path.join(DIST_DIR, 'assets');
const MAX_INDEX_JS_BYTES = 200 * 1024; // 200 KiB entry chunk budget

describe('Production bundle size and service-worker budget', () => {
  const hasDist = fs.existsSync(ASSETS_DIR);

  it.skipIf(!hasDist)('keeps dist/assets/index-*.js strictly below 200 KiB', () => {
    const indexChunks = fs
      .readdirSync(ASSETS_DIR)
      .filter((f) => /^index-.*\.js$/.test(f));
    expect(indexChunks.length).toBeGreaterThanOrEqual(1);
    for (const chunk of indexChunks) {
      const size = fs.statSync(path.join(ASSETS_DIR, chunk)).size;
      expect(
        size,
        `${chunk} (${size} bytes) exceeded ${MAX_INDEX_JS_BYTES} bytes budget`
      ).toBeLessThan(MAX_INDEX_JS_BYTES);
    }
  });

  it.skipIf(!fs.existsSync(path.join(DIST_DIR, 'sw.js')))(
    'keeps dist/sw.js free of wasm binaries, workers, and Supabase hosts',
    () => {
      const sw = fs.readFileSync(path.join(DIST_DIR, 'sw.js'), 'utf8');
      expect(sw).not.toContain('.wasm');
      expect(sw).not.toContain('onDeviceWorker');
      expect(sw).not.toContain('supabase.co');
    }
  );
});

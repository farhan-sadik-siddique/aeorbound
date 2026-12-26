import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import fixtureRaw from '../../content/demo/fixture.json';
import type { DemoFixture } from '../../lib/demoTypes';

const ROOT = path.resolve(__dirname, '../../..');

describe('#demo fixture and strict isolation', () => {
  const fixture = fixtureRaw as DemoFixture;

  it('uses strictly synthetic data with zero Repair tables or real personal emails', () => {
    expect(fixture.synthetic_only).toBe(true);
    expect(fixture.partners).toHaveLength(2);
    expect(fixture.partners[0].pulses.length).toBeGreaterThan(30);
    expect(fixture.cycle_starts.length).toBeGreaterThanOrEqual(3);
    expect(fixture.choices.length).toBeGreaterThan(10);
    expect(fixture.cards.length).toBeGreaterThan(20);
    expect(fixture.attunement.length).toBeGreaterThan(10);
    const raw = JSON.stringify(fixture).toLowerCase();
    expect(raw).not.toContain('repair_');
    expect(raw).not.toContain('supabase.co');
  });

  it('guarantees DemoScreen never imports Supabase, offlineDb, localStorage, or crypto sessions', () => {
    const code = fs
      .readFileSync(path.join(ROOT, 'src/features/demo/DemoScreen.tsx'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(code).not.toContain('supabase');
    expect(code).not.toContain('localStorage');
    expect(code).not.toContain('sessionStorage');
    expect(code).not.toContain('indexedDB');
    expect(code).not.toContain('offlineDb');
    expect(code).not.toContain('activeKeySession');
  });

  it('short-circuits #demo before AppInner mounts Supabase auth or Realtime', () => {
    const appRaw = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    expect(appRaw).toContain("if (hash === '#demo')");
    expect(appRaw).toContain('<DataSourceProvider mode="demo">');
    expect(appRaw).toContain("import('./features/insights/demoRunner')");
  });
});

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { en } from '../i18n/en';
import { bn } from '../i18n/bn';
import { COMMAND_PALETTE_ITEMS, PALETTE_GROUP_ORDER } from './commandPaletteItems';

describe('commandPaletteItems static navigation index', () => {
  it('covers all five primary tabs, quick actions, and Us destinations in EN and BN', () => {
    const ids = new Set(COMMAND_PALETTE_ITEMS.map((i) => i.id));
    expect(ids.has('tab-home')).toBe(true);
    expect(ids.has('tab-chat')).toBe(true);
    expect(ids.has('tab-play')).toBe(true);
    expect(ids.has('tab-story')).toBe(true);
    expect(ids.has('tab-us')).toBe(true);
    expect(ids.has('us-care')).toBe(true);
    expect(ids.has('us-security')).toBe(true);
    expect(ids.has('us-library')).toBe(true);
    expect(ids.has('us-settings')).toBe(true);
    expect(ids.has('feature-games')).toBe(true);

    const bengaliRe = /[\u0980-\u09FF]/;
    for (const item of COMMAND_PALETTE_ITEMS) {
      expect(en[item.labelKey], `EN label missing for ${item.labelKey}`).toBeTruthy();
      expect(bn[item.labelKey], `BN label missing for ${item.labelKey}`).toBeTruthy();
      expect(
        item.keywords.some((k) => bengaliRe.test(k)),
        `${item.id} must include Bengali search keywords`
      ).toBe(true);
      expect(
        item.keywords.some((k) => /[a-z]/i.test(k)),
        `${item.id} must include English search keywords`
      ).toBe(true);
    }

    expect(PALETTE_GROUP_ORDER.map((g) => g.id)).toEqual([
      'tabs',
      'actions',
      'features',
      'us',
    ]);
  });

  it('never references Repair or queries Supabase or private drawer data', () => {
    for (const rel of ['src/app/commandPaletteItems.ts', 'src/app/SearchPalette.tsx']) {
      const code = fs.readFileSync(path.resolve(__dirname, '../..', rel), 'utf8');
      expect(code, `${rel} must not query supabase`).not.toContain('supabase');
      expect(code, `${rel} must not query vault_items`).not.toContain('vault_items');
      expect(code, `${rel} must not reference repair`).not.toMatch(/\/repair|subTab:\s*['"]repair['"]/i);
    }
  });
});

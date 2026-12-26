import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  en,
  bn,
  formatDateIso,
  formatList,
  formatNumber,
  normalizeLanguage,
} from './index';

const ROOT = path.resolve(__dirname, '../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Bengali 360px layout, font metrics, and Library privacy audit', () => {
  it('defines Bengali line-height overrides and Noto Bengali font stacks in index.css', () => {
    const css = readRepoFile('src/index.css');
    expect(css).toContain(":root[lang='bn']");
    expect(css).toContain('--leading-heading: 1.42;');
    expect(css).toContain('--leading-ui: 1.58;');
    expect(css).toContain('--leading-body: 1.78;');
    expect(css).toContain('Noto Serif Bengali Variable');
    expect(css).toContain('Noto Sans Bengali Variable');
  });

  it('keeps 44px touch targets, 16px inputs, wrapping rules, and zero whitespace-nowrap on audited views', () => {
    const libraryRaw = readRepoFile('src/features/library/LibraryScreen.tsx');
    expect(libraryRaw).toContain('min-h-[44px]');
    expect(libraryRaw).toContain('text-base');
    expect(libraryRaw).toContain('break-words');
    expect(libraryRaw).toContain("t('library.translationDraft')");
    expect(en['library.translationDraft']).toBe('Translation not yet reviewed');
    expect(bn['library.translationDraft'].length).toBeGreaterThan(5);

    const auditedViews = [
      'src/features/library/LibraryScreen.tsx',
      'src/features/us/UsTab.tsx',
      'src/App.tsx',
      'src/features/story/StoryTab.tsx',
      'src/features/care/CareTab.tsx',
      'src/features/together/PlayTab.tsx',
    ];
    for (const rel of auditedViews) {
      expect(readRepoFile(rel), `Unexpected whitespace-nowrap in ${rel}`).not.toContain(
        'whitespace-nowrap'
      );
    }
  });

  it('keeps Library bookmarks in memory only and isolates RepairView from library and events', () => {
    const libraryDir = path.join(ROOT, 'src/features/library');
    for (const entry of fs.readdirSync(libraryDir)) {
      if (!/\.tsx?$/.test(entry) || /\.test\.tsx?$/.test(entry)) continue;
      const raw = fs.readFileSync(path.join(libraryDir, entry), 'utf8');
      const code = raw.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      expect(code, `${entry} must not use localStorage`).not.toContain('localStorage');
      expect(code, `${entry} must not use sessionStorage`).not.toContain('sessionStorage');
      expect(code, `${entry} must not reference offlineDb`).not.toContain('offlineDb');
      expect(code, `${entry} must not reference aeorbound_offline_v1`).not.toContain(
        'aeorbound_offline_v1'
      );
    }

    const repairRaw = readRepoFile('src/features/story/repair/RepairView.tsx');
    expect(repairRaw).not.toMatch(/from\s+['"][^'"]*library/i);
    expect(repairRaw).not.toMatch(/from\s+['"][^'"]*events/i);
  });

  it('keeps Library and guide content lazily imported out of App.tsx static graph', () => {
    const appRaw = readRepoFile('src/App.tsx');
    expect(appRaw).toContain("lazy(() => import('./features/library/LibraryScreen'))");
    expect(appRaw).not.toMatch(/from\s+['"]\.\/content\/guides\//);
    const loadRaw = readRepoFile('src/features/library/loadGuides.ts');
    expect(loadRaw).toContain("import('../../content/guides/en')");
    expect(loadRaw).toContain("import('../../content/guides/bn')");
    expect(loadRaw).toContain("import('../../content/glossary.bn.json')");
  });

  it('normalizes language values and formats bn-BD dates, numbers, and lists accurately', () => {
    expect(normalizeLanguage('bn')).toBe('bn');
    expect(normalizeLanguage('en')).toBe('en');
    expect(normalizeLanguage(null)).toBe('en');
    expect(normalizeLanguage('fr')).toBe('en');

    expect(formatNumber(123, 'bn', true)).toContain('১২৩');
    expect(formatNumber(123, 'bn', false)).toBe('123');
    expect(formatDateIso('2026-06-15', 'bn', true)).toContain('১৫');
    expect(formatList(['ক', 'খ', 'গ'], 'bn')).toContain('গ');
  });
});

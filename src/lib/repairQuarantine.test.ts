import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');

function walkFiles(dir: string, exts: ReadonlyArray<string>): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.venv' || entry.name === '__pycache__') {
        continue;
      }
      out.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

const ALLOWED_REPAIR_IMPORTERS = new Set([
  'src/App.tsx',
  'src/features/story/StoryTab.tsx',
]);

describe('Repair privacy quarantine', () => {
  it('excludes Repair from shared/event_registry.json', () => {
    const registryRaw = fs.readFileSync(path.join(ROOT, 'shared/event_registry.json'), 'utf8');
    expect(registryRaw.toLowerCase()).not.toContain('repair');
  });

  it('excludes all Repair tables and records from src/lib/backup.ts', () => {
    const backupRaw = fs.readFileSync(path.join(ROOT, 'src/lib/backup.ts'), 'utf8');
    expect(backupRaw.toLowerCase()).not.toContain('repair_threads');
    expect(backupRaw.toLowerCase()).not.toContain('repair_entries');
    expect(backupRaw.toLowerCase()).not.toContain('repair_confirmations');
  });

  it('prevents anything outside Repair from importing Repair modules (except routing shells)', () => {
    const files = [
      ...walkFiles(path.join(ROOT, 'src'), ['.ts', '.tsx']),
      ...walkFiles(path.join(ROOT, 'ml'), ['.py']),
    ];

    const violations: string[] = [];
    const importRegex = /(?:from\s+['"]([^'"]+)['"]|import\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\))/g;

    for (const file of files) {
      const rel = path.relative(ROOT, file).split(path.sep).join('/');
      if (rel.startsWith('src/features/story/repair/')) continue;
      if (rel === 'src/lib/repairQuarantine.test.ts') continue;
      if (ALLOWED_REPAIR_IMPORTERS.has(rel)) continue;

      const content = fs.readFileSync(file, 'utf8');
      for (const match of content.matchAll(importRegex)) {
        const spec = match[1] || match[2] || match[3] || '';
        if (/(^|\/)repair(\/|$)/i.test(spec)) {
          violations.push(`${rel} imports "${spec}"`);
        }
      }
      if (rel.startsWith('ml/') && /\brepair_(threads|entries|confirmations)\b/i.test(content)) {
        violations.push(`${rel} references a repair SQL table`);
      }
    }

    expect(violations).toEqual([]);
  });

  it('prevents Repair modules from importing or emitting analytics events', () => {
    const repairDir = path.join(ROOT, 'src/features/story/repair');
    const files = walkFiles(repairDir, ['.ts', '.tsx']);
    const violations: string[] = [];

    for (const file of files) {
      const rel = path.relative(ROOT, file).split(path.sep).join('/');
      const content = fs.readFileSync(file, 'utf8');
      if (/lib\/events|\brecordEvent\b/.test(content)) {
        violations.push(rel);
      }
    }

    expect(violations).toEqual([]);
  });
});

/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SEARCH_ALLOWLIST,
  SEARCH_DENYLIST,
  isAllowlistedSource,
  isDenylistedSource,
} from './sources';

function extractDatabaseTables(): string[] {
  const dbPath = path.resolve(process.cwd(), 'src/types/database.ts');
  const txt = fs.readFileSync(dbPath, 'utf8');
  const tablesBlock = txt.split('    Tables: {\n')[1]?.split('    Views: {\n')[0] ?? '';
  return Array.from(tablesBlock.matchAll(/^      ([a-z_]+): \{$/gm), (m) => m[1]);
}

describe('search source registry coverage', () => {
  const dbTables = extractDatabaseTables();
  const allowTables = SEARCH_ALLOWLIST.map((entry) => entry.table);
  const denyTables = SEARCH_DENYLIST.map((entry) => entry.table);

  it('classifies every table in src/types/database.ts into allowlist or denylist with zero overlap', () => {
    expect(dbTables.length).toBeGreaterThan(0);

    const allowSet = new Set<string>(allowTables);
    const denySet = new Set<string>(denyTables);

    expect(allowSet.size).toBe(allowTables.length);
    expect(denySet.size).toBe(denyTables.length);

    const overlap = allowTables.filter((t) => denySet.has(t));
    expect(overlap).toEqual([]);

    const missing = dbTables.filter((t) => !allowSet.has(t) && !denySet.has(t));
    expect(missing).toEqual([]);

    const unknown = [...allowTables, ...denyTables].filter((t) => !dbTables.includes(t));
    expect(unknown).toEqual([]);
  });

  it('strictly excludes Private Drawer, Repair, daily_answers, accord_votes, and attunement_answers', () => {
    const mustDeny = [
      'vault_items',
      'repair_threads',
      'repair_entries',
      'repair_confirmations',
      'daily_answers',
      'accord_votes',
      'attunement_answers',
      'invites',
    ];
    for (const table of mustDeny) {
      expect(isAllowlistedSource(table)).toBe(false);
      expect(isDenylistedSource(table)).toBe(true);
    }
    expect(allowTables.some((t) => t.toLowerCase().includes('repair'))).toBe(false);
  });

  it('records strict visibility predicates for agreements, love_jar_notes, and sealed_letters', () => {
    const agreements = SEARCH_ALLOWLIST.find((e) => e.table === 'agreements');
    expect(agreements?.sqlPredicate).toContain("status in ('active', 'reviewed')");

    const reasons = SEARCH_ALLOWLIST.find((e) => e.table === 'love_jar_notes');
    expect(reasons?.sqlPredicate).toContain('drawn_at is not null');

    const letters = SEARCH_ALLOWLIST.find((e) => e.table === 'sealed_letters');
    expect(letters?.sqlPredicate).toContain('couple_today(couple_id) >= unlock_date');
  });
});

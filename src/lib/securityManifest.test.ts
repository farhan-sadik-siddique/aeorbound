import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from '../../supabase/manifest.json';
import allowlist from '../../supabase/security/authenticated_functions_allowlist.json';

const ROOT = path.resolve(__dirname, '../..');

describe('Supabase manifest and security allowlist integrity', () => {
  it('lists every production SQL migration in supabase/ (excluding rollbacks and pass2.sql)', () => {
    const onDisk = fs
      .readdirSync(path.join(ROOT, 'supabase'))
      .filter((f) => f.endsWith('.sql') && !f.endsWith('_rollback.sql'))
      .map((f) => `supabase/${f}`)
      .sort();

    const excluded = new Set(manifest.excluded.map((e) => e.file));
    const expected = onDisk.filter((f) => !excluded.has(f));
    const listed = [...manifest.migrations].sort();

    expect(manifest.migrations[0]).toBe('supabase/royal.sql');
    expect(excluded.has('supabase/pass2.sql')).toBe(true);
    expect(listed).toEqual(expected);
  });

  it('lists every transactional test SQL file (excluding schema_lint and generated attack)', () => {
    const special = new Set([
      'supabase/tests/schema_lint.sql',
      'supabase/tests/generated_cross_couple_attack_test.sql',
    ]);
    const onDisk = fs
      .readdirSync(path.join(ROOT, 'supabase/tests'))
      .filter((f) => f.endsWith('.sql'))
      .map((f) => `supabase/tests/${f}`)
      .filter((f) => !special.has(f))
      .sort();

    expect([...manifest.tests].sort()).toEqual(onDisk);
  });

  it('restricts anon privileges to zero tables and keep_alive_ping only', () => {
    expect(allowlist.anon_table_privileges).toEqual([]);
    expect(allowlist.anon_executable_functions).toEqual(['keep_alive_ping']);
    expect(allowlist.authenticated_executable_functions).toContain('keep_alive_ping');
  });

  it('keeps schema_lint.sql allowlist synchronized with the JSON snapshot', () => {
    const lintSql = fs.readFileSync(path.join(ROOT, 'supabase/tests/schema_lint.sql'), 'utf8');
    for (const fn of allowlist.authenticated_executable_functions) {
      expect(lintSql, `schema_lint.sql missing ${fn}`).toContain(`'${fn}'`);
    }
  });
});

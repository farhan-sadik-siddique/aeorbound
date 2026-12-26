/// <reference types="node" />
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const EXCLUDED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.woff2', '.woff']);
const EXCLUDED_FILES = new Set(['package-lock.json']);

describe('No em dashes (U+2014) in tracked text files', () => {
  it('finds zero U+2014 characters across tracked repository text files', () => {
    const tracked = execSync('git ls-files', { encoding: 'utf8' })
      .trim()
      .split(/\r?\n/)
      .filter(Boolean);

    const violations: string[] = [];

    for (const rel of tracked) {
      if (
        rel.startsWith('node_modules/') ||
        rel.startsWith('dist/') ||
        rel.startsWith('.git/') ||
        rel.startsWith('supabase/.temp/') ||
        EXCLUDED_FILES.has(rel) ||
        EXCLUDED_EXTENSIONS.has(path.extname(rel).toLowerCase())
      ) {
        continue;
      }

      const full = path.resolve(process.cwd(), rel);
      if (!fs.existsSync(full)) continue;
      const content = fs.readFileSync(full, 'utf8');
      const lines = content.split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (line.includes('\u2014')) {
          violations.push(`${rel}:${idx + 1}: ${line.trim()}`);
        }
      });
    }

    expect(violations, violations.join('\n')).toEqual([]);
  });
});

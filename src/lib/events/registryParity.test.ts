/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import registryJson from '../../../shared/event_registry.json';
import { ALL_EVENT_TYPES, EVENT_REGISTRY, MODEL_KEYS } from './types';

function parseSqlEventTypes(sql: string): Array<{
  event_type: string;
  schema_version: number;
  visibility: string;
  allowed_payload_keys: string[];
}> {
  const blockMatch = sql.match(
    /insert into public\.event_types\s*\([^)]+\)\s*values([\s\S]*?)on conflict/i
  );
  if (!blockMatch) {
    throw new Error('Could not find event_types seed INSERT in supabase/v2_1_events.sql');
  }

  const rows: Array<{
    event_type: string;
    schema_version: number;
    visibility: string;
    allowed_payload_keys: string[];
  }> = [];

  const rowRe = /\(\s*'([^']+)'\s*,\s*(\d+)\s*,\s*'([^']+)'\s*,\s*array\[([^\]]*)\](?:::text\[\])?\s*\)/g;
  for (const match of blockMatch[1].matchAll(rowRe)) {
    const keysRaw = match[4].trim();
    const allowed_payload_keys = keysRaw
      ? keysRaw.split(',').map((k) => k.trim().replace(/^'|'$/g, ''))
      : [];
    rows.push({
      event_type: match[1],
      schema_version: Number(match[2]),
      visibility: match[3],
      allowed_payload_keys,
    });
  }
  return rows;
}

function parseSqlModelKeys(sql: string): string[] {
  const match = sql.match(/model_key in\s*\(([\s\S]*?)\)/i);
  if (!match) {
    throw new Error('Could not find model_key check constraint in supabase/v2_1_events.sql');
  }
  return Array.from(match[1].matchAll(/'([^']+)'/g), (m) => m[1]);
}

describe('event registry 3-way parity', () => {
  const sqlPath = path.resolve(process.cwd(), 'supabase/v2_1_events.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  const pyValidatorPath = path.resolve(process.cwd(), 'ml/validate.py');
  const pyValidator = fs.readFileSync(pyValidatorPath, 'utf8');

  it('keeps shared/event_registry.json, SQL event_types, and TypeScript types identical', () => {
    const jsonRows = registryJson.events.map((e) => ({
      event_type: e.event_type,
      schema_version: e.schema_version,
      visibility: e.visibility,
      allowed_payload_keys: [...e.allowed_payload_keys],
    }));

    const sqlRows = parseSqlEventTypes(sql);
    const tsRows = EVENT_REGISTRY.map((e) => ({
      event_type: e.event_type,
      schema_version: e.schema_version,
      visibility: e.visibility,
      allowed_payload_keys: [...e.allowed_payload_keys],
    }));

    expect(sqlRows).toEqual(jsonRows);
    expect(tsRows).toEqual(jsonRows);
    expect([...ALL_EVENT_TYPES]).toEqual(registryJson.events.map((e) => e.event_type));
  });

  it('keeps model_keys identical across shared/event_registry.json, SQL, and TypeScript', () => {
    const v25SqlPath = path.resolve(process.cwd(), 'supabase/v2_5_search.sql');
    const v25Sql = fs.readFileSync(v25SqlPath, 'utf8');
    const sqlKeys = parseSqlModelKeys(v25Sql);
    expect(sqlKeys).toEqual(registryJson.model_keys);
    expect([...MODEL_KEYS]).toEqual(registryJson.model_keys);
  });

  it('references shared/event_registry.json in ml/validate.py and never defines a repair event', () => {
    expect(pyValidator).toContain('shared');
    expect(pyValidator).toContain('event_registry.json');
    expect(registryJson.events.some((e) => e.event_type.toLowerCase().includes('repair'))).toBe(
      false
    );
  });
});

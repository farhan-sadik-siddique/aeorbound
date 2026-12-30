import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const APPLY_DIR = path.join(ROOT, 'supabase', 'apply');

/**
 * Manifest of stage SQL bundles.
 * Each entry generates supabase/apply/<stage>_apply.sql and supabase/apply/<stage>_test.sql.
 * Each source file runs inside its own transaction.
 */
const STAGES = [
  {
    name: 'v2_0_scale',
    applyFiles: ['supabase/v2_0_scale_1_10.sql'],
    testFiles: ['supabase/tests/v2_0_scale_1_10_test.sql'],
  },
  {
    name: 'v2_1',
    applyFiles: [
      'supabase/v2_1_events.sql',
      'supabase/v2_1_quality.sql',
    ],
    testFiles: [
      'supabase/tests/v2_1_events_test.sql',
      'supabase/tests/v2_1_quality_test.sql',
    ],
  },
  {
    name: 'v2_2',
    applyFiles: [
      'supabase/v2_2_accord.sql',
      'supabase/v2_2_attunement.sql',
      'supabase/v2_2_horizons.sql',
    ],
    testFiles: [
      'supabase/tests/v2_2_accord_test.sql',
      'supabase/tests/v2_2_attunement_test.sql',
      'supabase/tests/v2_2_horizons_test.sql',
    ],
  },
  {
    name: 'v2_3',
    applyFiles: [
      'supabase/v2_3_timeline.sql',
      'supabase/v2_3_rituals.sql',
      'supabase/v2_3_repair.sql',
      'supabase/v2_3_reviews.sql',
    ],
    testFiles: [
      'supabase/tests/v2_3_timeline_test.sql',
      'supabase/tests/v2_3_rituals_test.sql',
      'supabase/tests/v2_3_repair_test.sql',
      'supabase/tests/v2_3_reviews_test.sql',
      'supabase/tests/v2_3_isolation_test.sql',
    ],
  },
  {
    name: 'v2_5',
    applyFiles: [
      'supabase/v2_5_search.sql',
    ],
    testFiles: [
      'supabase/tests/v2_5_search_test.sql',
    ],
  },
  {
    name: 'v2_5_1',
    applyFiles: [
      'supabase/v2_5_1_hardening.sql',
    ],
    testFiles: [
      'supabase/tests/v2_5_1_hardening_test.sql',
    ],
  },
  {
    name: 'v2_6',
    applyFiles: [
      'supabase/v2_6_crdt.sql',
      'supabase/v2_6_encryption.sql',
    ],
    testFiles: [
      'supabase/tests/v2_6_crdt_test.sql',
      'supabase/tests/v2_6_encryption_test.sql',
    ],
  },
  {
    name: 'v2_7',
    applyFiles: [
      'supabase/v2_7_i18n.sql',
    ],
    testFiles: [
      'supabase/tests/v2_7_i18n_test.sql',
    ],
  },
  {
    name: 'v2_8',
    applyFiles: [
      'supabase/v2_8_push.sql',
    ],
    testFiles: [
      'supabase/tests/v2_8_push_test.sql',
    ],
  },
  {
    name: 'v3_0_stage1',
    applyFiles: [
      'supabase/v3_0_stage1_rls_hardening.sql',
    ],
    testFiles: [
      'supabase/tests/v3_0_stage1_isolation_test.sql',
    ],
  },
  {
    name: 'v3_1_stage2',
    applyFiles: [
      'supabase/v3_1_stage2_chat.sql',
    ],
    testFiles: [
      'supabase/tests/v3_1_stage2_chat_test.sql',
    ],
  },
  {
    name: 'v3_2_stage3',
    applyFiles: [
      'supabase/v3_2_stage3_media_push.sql',
    ],
    testFiles: [
      'supabase/tests/v3_2_stage3_media_push_test.sql',
    ],
  },
  {
    name: 'v3_3_stage4',
    applyFiles: [
      'supabase/v3_3_stage4_calls.sql',
    ],
    testFiles: [
      'supabase/tests/v3_3_stage4_calls_test.sql',
    ],
  },
  {
    name: 'v3_4_stage5',
    applyFiles: [
      'supabase/v3_4_stage5_games.sql',
    ],
    testFiles: [
      'supabase/tests/v3_4_stage5_games_test.sql',
    ],
  },
  {
    name: 'v3_5_stage6',
    applyFiles: [
      'supabase/v3_5_stage6_ransom_ludo.sql',
    ],
    testFiles: [
      'supabase/tests/v3_5_stage6_ransom_ludo_test.sql',
    ],
  },
  {
    name: 'v3_6_stage7',
    applyFiles: [
      'supabase/v3_6_stage7_empire.sql',
    ],
    testFiles: [
      'supabase/tests/v3_6_stage7_empire_test.sql',
    ],
  },
  {
    name: 'v3_7_stage8',
    applyFiles: [
      'supabase/v3_7_stage8_couple_extras.sql',
    ],
    testFiles: [
      'supabase/tests/v3_7_stage8_couple_extras_test.sql',
    ],
  },
  {
    name: 'v3_7_1_service_role_grants',
    applyFiles: [
      'supabase/v3_7_1_service_role_grants.sql',
    ],
    testFiles: [
      'supabase/tests/v3_7_1_service_role_grants_test.sql',
    ],
  },
  {
    name: 'v3_8_living_counter',
    applyFiles: [
      'supabase/v3_8_living_counter.sql',
    ],
    testFiles: [
      'supabase/tests/v3_8_living_counter_test.sql',
    ],
  },
  {
    name: 'v3_9_games_v2',
    applyFiles: [
      'supabase/v3_9_games_v2.sql',
    ],
    testFiles: [
      'supabase/tests/v3_9_games_v2_test.sql',
    ],
  },
  {
    name: 'v3_9_1_chess_strategy',
    applyFiles: [
      'supabase/v3_9_1_chess_strategy.sql',
    ],
    testFiles: [
      'supabase/tests/v3_9_1_chess_strategy_test.sql',
    ],
  },
  {
    name: 'v3_10_watch_together',
    applyFiles: [
      'supabase/v3_10_watch_together.sql',
    ],
    testFiles: [
      'supabase/tests/v3_10_watch_together_test.sql',
    ],
  },
];

function stripTrailingNewlines(text) {
  return text.replace(/\r\n/g, '\n').trimEnd();
}

function buildBundle(stageName, kind, files) {
  const header = [
    '-- ============================================================',
    `-- GENERATED FILE: supabase/apply/${stageName}_${kind}.sql`,
    '-- Built by scripts/build-apply.mjs. Do not edit by hand.',
    `-- Files included (${files.length}):`,
    ...files.map((f) => `--   - ${f}`),
    '-- ============================================================',
    '',
  ].join('\n');

  const sections = files.map((relPath) => {
    const absPath = path.join(ROOT, relPath);
    if (!fs.existsSync(absPath)) {
      throw new Error(`Missing SQL source file: ${relPath}`);
    }
    const content = stripTrailingNewlines(fs.readFileSync(absPath, 'utf8'));
    const hasOwnTx = /^\s*begin\s*;/im.test(content);
    const body = hasOwnTx
      ? content
      : `begin;\n\n${content}\n\ncommit;`;

    return [
      `-- >>> START ${relPath}`,
      body,
      `-- <<< END ${relPath}`,
      '',
    ].join('\n');
  });

  return `${header}${sections.join('\n')}`;
}

function sha256(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex').toUpperCase();
}

const isCheckMode = process.argv.includes('--check');
let mismatchCount = 0;

if (!isCheckMode) {
  fs.mkdirSync(APPLY_DIR, { recursive: true });
}

for (const stage of STAGES) {
  for (const [kind, files] of [
    ['apply', stage.applyFiles],
    ['test', stage.testFiles],
  ]) {
    const outRel = `supabase/apply/${stage.name}_${kind}.sql`;
    const outAbs = path.join(ROOT, outRel);
    const expected = buildBundle(stage.name, kind, files);

    if (isCheckMode) {
      if (!fs.existsSync(outAbs)) {
        console.error(`MISSING: ${outRel} does not exist. Run: node scripts/build-apply.mjs`);
        mismatchCount += 1;
        continue;
      }
      const actual = fs.readFileSync(outAbs, 'utf8').replace(/\r\n/g, '\n');
      if (actual !== expected) {
        console.error(`OUTDATED: ${outRel} differs from generated output. Run: node scripts/build-apply.mjs`);
        mismatchCount += 1;
        continue;
      }
      console.log(`OK ${outRel} SHA-256 ${sha256(actual)}`);
    } else {
      fs.writeFileSync(outAbs, expected, 'utf8');
      console.log(`WROTE ${outRel} SHA-256 ${sha256(expected)}`);
    }
  }
}

if (mismatchCount > 0) {
  process.exit(1);
}

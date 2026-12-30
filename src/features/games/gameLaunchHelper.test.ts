import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { GAME_REGISTRY } from './gameRegistry';
import {
  createDemoGameSession,
  isMissingGameMigrationError,
  SUPPORTED_GAME_KINDS,
} from './gameLaunchHelper';

const ROOT = path.resolve(__dirname, '../../..');

describe('Games 5 to 11 launch helpers and render branch coverage', () => {
  it('detects missing SQL migration errors from create_game_session', () => {
    expect(isMissingGameMigrationError('Game kind is not yet available')).toBe(true);
    expect(
      isMissingGameMigrationError('new row violates check constraint "game_sessions_kind_check"')
    ).toBe(true);
    expect(isMissingGameMigrationError('Network timeout')).toBe(false);
  });

  it('creates valid local demo sessions for all 11 registered games including games 5 to 11', () => {
    const hubRaw = fs.readFileSync(path.join(ROOT, 'src/features/games/GamesHubScreen.tsx'), 'utf8');
    const games5To11 = [
      'word_race',
      'dots_boxes',
      'four_in_a_row',
      'mancala',
      'reversi',
      'quarto',
      'chess',
    ] as const;

    expect(GAME_REGISTRY).toHaveLength(11);
    for (const entry of GAME_REGISTRY) {
      expect(SUPPORTED_GAME_KINDS.has(entry.kind)).toBe(true);
      expect(hubRaw).toContain(`selectedSession.kind === '${entry.kind}'`);
      const session = createDemoGameSession(entry.kind, 'demo-couple', 'me-1', 'partner-1');
      expect(session.kind).toBe(entry.kind);
      expect(session.player_a).toBe('me-1');
      expect(session.player_b).toBe('partner-1');
      expect(session.public_state).toBeTruthy();
    }

    for (const kind of games5To11) {
      const s = createDemoGameSession(kind, 'demo-couple', 'me-1', 'partner-1');
      expect(s.status).toBe('active');
      expect(s.current_turn_user_id).toBe('me-1');
    }

    const chess = createDemoGameSession('chess', 'demo-couple', 'w-id', 'b-id');
    expect((chess.public_state as Record<string, unknown>).ply).toBe(0);
    expect((chess.public_state as Record<string, unknown>).white_user_id).toBe('w-id');
    expect((chess.public_state as Record<string, unknown>).black_user_id).toBe('b-id');
  });

  it('keeps zero inline scripts in index.html so strict CSP produces no warnings', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)/i);
    expect(html).toContain('<script src="/theme-init.js"></script>');
    expect(fs.existsSync(path.join(ROOT, 'public/theme-init.js'))).toBe(true);
  });
});

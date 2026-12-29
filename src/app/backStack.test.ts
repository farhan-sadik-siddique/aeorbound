import { describe, expect, it } from 'vitest';
import {
  INITIAL_BACK_STACK_STATE,
  peekTopBackEntry,
  popTopBackEntry,
  pushBackEntry,
  reconcileBackStack,
  removeBackEntry,
  readHistoryDepth,
  HISTORY_STATE_KEY,
} from './backStack';

describe('backStack deterministic state machine', () => {
  it('closes overlays before underlying secondary screens', () => {
    let state = INITIAL_BACK_STACK_STATE;
    state = pushBackEntry(state, 'screen', 'games').state;
    state = pushBackEntry(state, 'overlay', 'quick_actions').state;
    state = pushBackEntry(state, 'overlay', 'search_palette').state;

    expect(peekTopBackEntry(state)?.id).toBe('search_palette');

    const pop1 = popTopBackEntry(state);
    expect(pop1.popped?.kind).toBe('overlay');
    expect(pop1.popped?.id).toBe('search_palette');

    const pop2 = popTopBackEntry(pop1.state);
    expect(pop2.popped?.kind).toBe('overlay');
    expect(pop2.popped?.id).toBe('quick_actions');

    const pop3 = popTopBackEntry(pop2.state);
    expect(pop3.popped?.kind).toBe('screen');
    expect(pop3.popped?.id).toBe('games');

    const pop4 = popTopBackEntry(pop3.state);
    expect(pop4.popped).toBeNull();
    expect(pop4.state.entries).toEqual([]);
  });

  it('inserts secondary screens underneath currently open overlays', () => {
    let state = INITIAL_BACK_STACK_STATE;
    state = pushBackEntry(state, 'overlay', 'search_palette').state;
    state = pushBackEntry(state, 'screen', 'library').state;

    expect(state.entries.map((e) => `${e.kind}:${e.id}`)).toEqual([
      'screen:library',
      'overlay:search_palette',
    ]);
    expect(peekTopBackEntry(state)?.id).toBe('search_palette');
  });

  it('deduplicates repeated pushes and supports direct removal', () => {
    let state = INITIAL_BACK_STACK_STATE;
    const first = pushBackEntry(state, 'overlay', 'quick_actions');
    expect(first.pushed).toBe(true);
    state = first.state;

    const dup = pushBackEntry(state, 'overlay', 'quick_actions');
    expect(dup.pushed).toBe(false);
    expect(dup.state.entries).toHaveLength(1);

    const removed = removeBackEntry(dup.state, 'overlay', 'quick_actions');
    expect(removed.removed?.id).toBe('quick_actions');
    expect(removed.state.entries).toHaveLength(0);
  });

  it('reconciles desired screens and overlays cleanly', () => {
    const step1 = reconcileBackStack(INITIAL_BACK_STACK_STATE, {
      screens: ['search'],
      overlays: ['quick_actions'],
    });
    expect(step1.addedCount).toBe(2);
    expect(step1.removedCount).toBe(0);
    expect(step1.state.entries.map((e) => e.id)).toEqual(['search', 'quick_actions']);

    const step2 = reconcileBackStack(step1.state, {
      screens: ['search'],
      overlays: [],
    });
    expect(step2.addedCount).toBe(0);
    expect(step2.removedCount).toBe(1);
    expect(step2.state.entries.map((e) => e.id)).toEqual(['search']);
  });

  it('reads history depth safely', () => {
    expect(readHistoryDepth(null)).toBe(0);
    expect(readHistoryDepth({})).toBe(0);
    expect(readHistoryDepth({ [HISTORY_STATE_KEY]: -2 })).toBe(0);
    expect(readHistoryDepth({ [HISTORY_STATE_KEY]: 3.9 })).toBe(3);
  });
});

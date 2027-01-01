/**
 * Deterministic overlay and secondary-screen back-stack controller.
 *
 * Coordinates browser/Android hardware Back (`popstate`) so open overlays
 * (`quick_actions`, `search_palette`) close BEFORE secondary screens
 * (`games`, `search`, `insights`, `library`), and secondary screens close
 * before leaving the active tab.
 */

export type BackOverlayId = 'quick_actions' | 'search_palette';
export type BackScreenId = 'games' | 'watch' | 'search' | 'insights' | 'library';
export type BackEntryKind = 'overlay' | 'screen';

export interface BackEntry {
  kind: BackEntryKind;
  id: BackOverlayId | BackScreenId;
  token: number;
}

export interface BackStackState {
  entries: BackEntry[];
  nextToken: number;
}

export const INITIAL_BACK_STACK_STATE: BackStackState = {
  entries: [],
  nextToken: 1,
};

export interface PopResult {
  state: BackStackState;
  popped: BackEntry | null;
}

/**
 * Push an overlay or screen entry onto the stack.
 * Overlays always sit at the top of the stack. Duplicate entries with the same
 * (kind, id) are moved to the top without creating duplicates.
 */
export function pushBackEntry(
  state: BackStackState,
  kind: BackEntryKind,
  id: BackOverlayId | BackScreenId
): { state: BackStackState; entry: BackEntry; pushed: boolean } {
  const existingIdx = state.entries.findIndex((e) => e.kind === kind && e.id === id);
  if (existingIdx !== -1) {
    // Already at top: no-op.
    if (existingIdx === state.entries.length - 1) {
      return { state, entry: state.entries[existingIdx], pushed: false };
    }
    const existing = state.entries[existingIdx];
    const without = state.entries.filter((_, idx) => idx !== existingIdx);
    const ordered =
      kind === 'overlay'
        ? [...without, existing]
        : insertScreenBelowOverlays(without, existing);
    return {
      state: { ...state, entries: ordered },
      entry: existing,
      pushed: false,
    };
  }

  const entry: BackEntry = { kind, id, token: state.nextToken };
  const nextEntries =
    kind === 'overlay'
      ? [...state.entries, entry]
      : insertScreenBelowOverlays(state.entries, entry);

  return {
    state: {
      entries: nextEntries,
      nextToken: state.nextToken + 1,
    },
    entry,
    pushed: true,
  };
}

function insertScreenBelowOverlays(entries: ReadonlyArray<BackEntry>, entry: BackEntry): BackEntry[] {
  const firstOverlayIdx = entries.findIndex((e) => e.kind === 'overlay');
  if (firstOverlayIdx === -1) {
    return [...entries, entry];
  }
  return [
    ...entries.slice(0, firstOverlayIdx),
    entry,
    ...entries.slice(firstOverlayIdx),
  ];
}

/**
 * Remove a specific entry (for example when closed via UI button/Escape rather than Back).
 */
export function removeBackEntry(
  state: BackStackState,
  kind: BackEntryKind,
  id: BackOverlayId | BackScreenId
): { state: BackStackState; removed: BackEntry | null } {
  const idx = state.entries.findIndex((e) => e.kind === kind && e.id === id);
  if (idx === -1) {
    return { state, removed: null };
  }
  return {
    state: {
      ...state,
      entries: state.entries.filter((_, i) => i !== idx),
    },
    removed: state.entries[idx],
  };
}

/**
 * Pop the top entry respecting priority: overlays always close before screens.
 */
export function popTopBackEntry(state: BackStackState): PopResult {
  if (state.entries.length === 0) {
    return { state, popped: null };
  }
  let targetIdx = -1;
  for (let i = state.entries.length - 1; i >= 0; i--) {
    if (state.entries[i].kind === 'overlay') {
      targetIdx = i;
      break;
    }
  }
  if (targetIdx === -1) {
    targetIdx = state.entries.length - 1;
  }
  const popped = state.entries[targetIdx];
  return {
    state: {
      ...state,
      entries: state.entries.filter((_, i) => i !== targetIdx),
    },
    popped,
  };
}

export function peekTopBackEntry(state: BackStackState): BackEntry | null {
  if (state.entries.length === 0) return null;
  for (let i = state.entries.length - 1; i >= 0; i--) {
    if (state.entries[i].kind === 'overlay') return state.entries[i];
  }
  return state.entries[state.entries.length - 1];
}

export function reconcileBackStack(
  state: BackStackState,
  active: {
    overlays: ReadonlyArray<BackOverlayId>;
    screens: ReadonlyArray<BackScreenId>;
  }
): { state: BackStackState; addedCount: number; removedCount: number } {
  let next = state;
  let removedCount = 0;
  let addedCount = 0;

  const desiredOverlays = new Set<BackOverlayId>(active.overlays);
  const desiredScreens = new Set<BackScreenId>(active.screens);

  for (const entry of state.entries) {
    if (entry.kind === 'overlay' && !desiredOverlays.has(entry.id as BackOverlayId)) {
      const res = removeBackEntry(next, 'overlay', entry.id);
      next = res.state;
      if (res.removed) removedCount += 1;
    }
    if (entry.kind === 'screen' && !desiredScreens.has(entry.id as BackScreenId)) {
      const res = removeBackEntry(next, 'screen', entry.id);
      next = res.state;
      if (res.removed) removedCount += 1;
    }
  }

  for (const screenId of active.screens) {
    const res = pushBackEntry(next, 'screen', screenId);
    next = res.state;
    if (res.pushed) addedCount += 1;
  }

  for (const overlayId of active.overlays) {
    const res = pushBackEntry(next, 'overlay', overlayId);
    next = res.state;
    if (res.pushed) addedCount += 1;
  }

  return { state: next, addedCount, removedCount };
}

export const HISTORY_STATE_KEY = '__aeorboundBackStackDepth';

export interface HistoryLike {
  state: unknown;
  pushState: (data: unknown, unused: string, url?: string | URL | null) => void;
  back: () => void;
}

export function readHistoryDepth(state: unknown): number {
  if (state && typeof state === 'object' && HISTORY_STATE_KEY in state) {
    const val = (state as Record<string, unknown>)[HISTORY_STATE_KEY];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      return Math.floor(val);
    }
  }
  return 0;
}

export function writeHistoryDepth(historyObj: HistoryLike, depth: number): void {
  const base =
    historyObj.state && typeof historyObj.state === 'object'
      ? (historyObj.state as Record<string, unknown>)
      : {};
  historyObj.pushState({ ...base, [HISTORY_STATE_KEY]: depth }, '');
}

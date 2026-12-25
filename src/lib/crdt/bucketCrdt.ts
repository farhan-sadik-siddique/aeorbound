import { compareHlc } from './hlc';
import { sortByPositionKey } from './fractionalIndex';

export type BucketStatus = 'open' | 'done';

export interface BucketCrdtItem {
  id: string;
  title: string;
  title_hlc: string;
  notes: string | null;
  notes_hlc: string;
  status: BucketStatus;
  status_hlc: string;
  position_key: string;
  position_hlc: string;
  added_hlc: string;
  deleted_hlc: string | null;
}

export type BucketCrdtState = Record<string, BucketCrdtItem>;

function pickRegister<T extends string | null>(
  valA: T,
  hlcA: string,
  valB: T,
  hlcB: string
): { value: T; hlc: string } {
  const cmp = compareHlc(hlcA, hlcB);
  if (cmp > 0) return { value: valA, hlc: hlcA };
  if (cmp < 0) return { value: valB, hlc: hlcB };
  // Deterministic total-order tie break preserves commutativity and associativity.
  const sA = valA ?? '';
  const sB = valB ?? '';
  return sA >= sB ? { value: valA, hlc: hlcA } : { value: valB, hlc: hlcB };
}

function pickMaxHlc(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return compareHlc(a, b) >= 0 ? a : b;
}

/**
 * Merges two versions of the same bucket item.
 * Commutative, associative, and idempotent across all field registers.
 */
export function mergeBucketItem(a: BucketCrdtItem, b: BucketCrdtItem): BucketCrdtItem {
  if (a.id !== b.id) {
    throw new Error(`Cannot merge different bucket item IDs: ${a.id} vs ${b.id}`);
  }
  const title = pickRegister(a.title, a.title_hlc, b.title, b.title_hlc);
  const notes = pickRegister(a.notes, a.notes_hlc, b.notes, b.notes_hlc);
  const status = pickRegister(a.status, a.status_hlc, b.status, b.status_hlc);
  const position = pickRegister(a.position_key, a.position_hlc, b.position_key, b.position_hlc);
  const addedHlc = pickMaxHlc(a.added_hlc, b.added_hlc) ?? a.added_hlc;
  const deletedHlc = pickMaxHlc(a.deleted_hlc, b.deleted_hlc);

  return {
    id: a.id,
    title: title.value,
    title_hlc: title.hlc,
    notes: notes.value,
    notes_hlc: notes.hlc,
    status: status.value,
    status_hlc: status.hlc,
    position_key: position.value,
    position_hlc: position.hlc,
    added_hlc: addedHlc,
    deleted_hlc: deletedHlc,
  };
}

/**
 * Add-wins visibility check: item is alive unless deleted_hlc is strictly
 * greater than added_hlc. Concurrent add vs delete keeps the item visible.
 */
export function isBucketItemVisible(item: BucketCrdtItem): boolean {
  if (!item.deleted_hlc) return true;
  return compareHlc(item.added_hlc, item.deleted_hlc) >= 0;
}

export function mergeBucketStates(a: BucketCrdtState, b: BucketCrdtState): BucketCrdtState {
  const out: BucketCrdtState = { ...a };
  for (const [id, itemB] of Object.entries(b)) {
    const existing = out[id];
    out[id] = existing ? mergeBucketItem(existing, itemB) : itemB;
  }
  return out;
}

export function applyBucketOps(
  state: BucketCrdtState,
  ops: ReadonlyArray<BucketCrdtItem>
): BucketCrdtState {
  let next: BucketCrdtState = { ...state };
  for (const op of ops) {
    const existing = next[op.id];
    next[op.id] = existing ? mergeBucketItem(existing, op) : op;
  }
  return next;
}

export function listVisibleBucketItems(state: BucketCrdtState): BucketCrdtItem[] {
  return sortByPositionKey(Object.values(state).filter(isBucketItemVisible));
}

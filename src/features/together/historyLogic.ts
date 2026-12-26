import { getTodayIsoInTimezone } from '../../lib/dates';
import { slugifyEventId } from '../../lib/events';
import type { ChoiceMadePayload } from '../../lib/events';
import type { CouponItem } from '../../types';

export interface SplitPromises {
  active: CouponItem[];
  redeemed: CouponItem[];
}

export function splitPromisesByStatus(promises: ReadonlyArray<CouponItem>): SplitPromises {
  const active: CouponItem[] = [];
  const redeemed: CouponItem[] = [];

  for (const item of promises) {
    if (item.redeemed_at) redeemed.push(item);
    else active.push(item);
  }

  active.sort((a, b) => b.created_at.localeCompare(a.created_at));
  redeemed.sort((a, b) => (b.redeemed_at ?? '').localeCompare(a.redeemed_at ?? ''));
  return { active, redeemed };
}

export function formatIsoDateInCoupleTimezone(
  isoTimestamp: string,
  coupleTimezone: string
): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return isoTimestamp.slice(0, 10);
  return getTodayIsoInTimezone(coupleTimezone, parsed);
}

export function buildCompassChoicePayload(
  activeLabels: ReadonlyArray<string>,
  chosenLabel: string
): ChoiceMadePayload {
  return {
    surface: 'compass',
    offered_ids: activeLabels.slice(0, 12).map((label) => slugifyEventId(label)),
    chosen_id: slugifyEventId(chosenLabel),
  };
}

export interface CompassHistoryEntry {
  id: string;
  chosen_id: string;
  offered_ids: string[];
  local_date: string;
  occurred_at: string;
}

export interface EventRowLike {
  id: string;
  event_type: string;
  local_date: string;
  occurred_at: string;
  payload: unknown;
}

export function extractCompassHistory(
  events: ReadonlyArray<EventRowLike>
): CompassHistoryEntry[] {
  const items: CompassHistoryEntry[] = [];

  for (const event of events) {
    if (event.event_type !== 'choice_made') continue;
    const payload = event.payload as Record<string, unknown> | null;
    if (!payload || payload.surface !== 'compass') continue;
    const chosenId = typeof payload.chosen_id === 'string' ? payload.chosen_id : '';
    if (!chosenId) continue;
    const offeredRaw = Array.isArray(payload.offered_ids) ? payload.offered_ids : [];
    const offeredIds = offeredRaw.filter((v): v is string => typeof v === 'string');
    items.push({
      id: event.id,
      chosen_id: chosenId,
      offered_ids: offeredIds,
      local_date: event.local_date,
      occurred_at: event.occurred_at,
    });
  }

  items.sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
  return items;
}

export function resolveCompassDisplayLabel(
  chosenId: string,
  knownLabels: ReadonlyArray<string>
): string {
  const match = knownLabels.find((label) => slugifyEventId(label) === chosenId);
  if (match) return match;
  return chosenId.replace(/[-_]+/g, ' ');
}

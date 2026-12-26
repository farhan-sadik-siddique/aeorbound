import { diffCalendarDays } from '../../lib/dates';
import type { CardDeck, ConversationCard } from '../../data/cards';

export const CARD_NO_REPEAT_DAYS = 60;

export interface CardDrawHistoryItem {
  card_id: string;
  deck: string;
  local_date: string;
  occurred_at: string;
}

/**
 * Returns card IDs drawn strictly within the last `windowDays` calendar days
 * relative to `todayIso` (in the couple timezone).
 * A card drawn 59 days ago is blocked; a card drawn 60 or more days ago is eligible again.
 */
export function getRecentlyDrawnCardIds(
  history: ReadonlyArray<CardDrawHistoryItem>,
  todayIso: string,
  windowDays: number = CARD_NO_REPEAT_DAYS
): Set<string> {
  const blocked = new Set<string>();
  for (const item of history) {
    const elapsed = diffCalendarDays(item.local_date, todayIso);
    if (!Number.isNaN(elapsed) && elapsed >= 0 && elapsed < windowDays) {
      blocked.add(item.card_id);
    }
  }
  return blocked;
}

export function filterEligibleCards(
  allCards: ReadonlyArray<ConversationCard>,
  deck: CardDeck,
  history: ReadonlyArray<CardDrawHistoryItem>,
  todayIso: string,
  windowDays: number = CARD_NO_REPEAT_DAYS
): ConversationCard[] {
  const blocked = getRecentlyDrawnCardIds(history, todayIso, windowDays);
  return allCards.filter((card) => card.deck === deck && !blocked.has(card.id));
}

export function pickRandomCard(
  eligible: ReadonlyArray<ConversationCard>,
  rng: () => number = Math.random
): ConversationCard | null {
  if (eligible.length === 0) return null;
  const idx = Math.min(eligible.length - 1, Math.max(0, Math.floor(rng() * eligible.length)));
  return eligible[idx];
}

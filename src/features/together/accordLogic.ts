import type { AccordResultRow } from '../../types/stage22';

export function normalizeAccordLabel(label: string): string {
  return label.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function getNextUnvotedIndex(
  items: ReadonlyArray<Pick<AccordResultRow, 'my_vote'>>,
  currentIndex: number
): number {
  if (items.length === 0) return 0;
  for (let offset = 1; offset <= items.length; offset++) {
    const idx = (currentIndex + offset) % items.length;
    if (items[idx].my_vote === null) return idx;
  }
  return Math.min(items.length - 1, currentIndex + 1 < items.length ? currentIndex + 1 : 0);
}

export function summarizeAccordResults(
  items: ReadonlyArray<AccordResultRow>
): {
  total: number;
  votedCount: number;
  matches: AccordResultRow[];
} {
  const votedCount = items.filter((item) => item.my_vote !== null).length;
  const matches = items.filter((item) => item.matched === true);
  return {
    total: items.length,
    votedCount,
    matches,
  };
}

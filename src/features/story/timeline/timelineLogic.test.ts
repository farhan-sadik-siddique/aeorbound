import { describe, expect, it } from 'vitest';
import type { TimelineFeedRow } from '../../../types/stage23';
import { filterTimelineByKind, groupTimelineByYearAndMonth } from './timelineLogic';

const ITEMS: TimelineFeedRow[] = [
  { kind: 'entry', item_date: '2025-12-03', title: 'Winter walk', ref_id: 'r1' },
  { kind: 'letter', item_date: '2026-02-14', title: 'Letter from Partner', ref_id: 'r2' },
  { kind: 'milestone', item_date: '2026-12-01', title: 'Anniversary', ref_id: 'r3' },
  { kind: 'entry', item_date: '2026-12-10', title: 'New apartment', ref_id: 'r4' },
];

describe('timeline logic', () => {
  it('filters feed rows by kind', () => {
    expect(filterTimelineByKind(ITEMS, 'all')).toHaveLength(4);
    expect(filterTimelineByKind(ITEMS, 'entry').map((i) => i.ref_id)).toEqual(['r1', 'r4']);
    expect(filterTimelineByKind(ITEMS, 'letter').map((i) => i.ref_id)).toEqual(['r2']);
  });

  it('groups items by year and month descending', () => {
    const grouped = groupTimelineByYearAndMonth(ITEMS);
    expect(grouped.map((g) => g.year)).toEqual(['2026', '2025']);
    expect(grouped[0].months.map((m) => m.monthLabel)).toEqual(['December', 'February']);
    expect(grouped[0].months[0].items.map((i) => i.ref_id)).toEqual(['r4', 'r3']);
    expect(grouped[1].months[0].monthLabel).toBe('December');
  });

  it('returns empty array for empty input', () => {
    expect(groupTimelineByYearAndMonth([])).toEqual([]);
  });
});

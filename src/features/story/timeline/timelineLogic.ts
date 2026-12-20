import type { TimelineFeedRow } from '../../../types/stage23';

export const TIMELINE_KIND_LABELS: Record<string, string> = {
  all: 'All',
  entry: 'Entry',
  milestone: 'Special day',
  letter: 'Letter',
  bucket: 'Bucket list',
  promise: 'Promise',
  fund: 'Fund reached',
};

export interface TimelineMonthGroup {
  yearMonth: string; // YYYY-MM
  year: string;
  monthLabel: string;
  items: TimelineFeedRow[];
}

export interface TimelineYearGroup {
  year: string;
  months: TimelineMonthGroup[];
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function filterTimelineByKind(
  items: ReadonlyArray<TimelineFeedRow>,
  kind: string
): TimelineFeedRow[] {
  if (!kind || kind === 'all') return [...items];
  return items.filter((item) => item.kind === kind);
}

export function groupTimelineByYearAndMonth(
  items: ReadonlyArray<TimelineFeedRow>
): TimelineYearGroup[] {
  const ordered = [...items].sort(
    (a, b) =>
      b.item_date.localeCompare(a.item_date) ||
      a.kind.localeCompare(b.kind) ||
      a.ref_id.localeCompare(b.ref_id)
  );

  const yearMap = new Map<string, Map<string, TimelineFeedRow[]>>();

  for (const item of ordered) {
    const year = item.item_date.slice(0, 4);
    const yearMonth = item.item_date.slice(0, 7);
    let monthMap = yearMap.get(year);
    if (!monthMap) {
      monthMap = new Map<string, TimelineFeedRow[]>();
      yearMap.set(year, monthMap);
    }
    let list = monthMap.get(yearMonth);
    if (!list) {
      list = [];
      monthMap.set(yearMonth, list);
    }
    list.push(item);
  }

  return [...yearMap.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([year, monthMap]) => ({
      year,
      months: [...monthMap.entries()]
        .sort(([a], [b]) => b.localeCompare(a))
        .map(([yearMonth, groupItems]) => {
          const monthIdx = Math.max(0, Math.min(11, Number(yearMonth.slice(5, 7)) - 1));
          return {
            yearMonth,
            year,
            monthLabel: MONTH_NAMES[monthIdx] ?? yearMonth,
            items: groupItems,
          };
        }),
    }));
}

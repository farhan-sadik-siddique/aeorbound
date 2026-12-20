import { describe, expect, it } from 'vitest';
import type { AccordResultRow } from '../../types/stage22';
import {
  getNextUnvotedIndex,
  normalizeAccordLabel,
  summarizeAccordResults,
} from './accordLogic';

const ROWS: AccordResultRow[] = [
  { item_id: '1', label: 'Corner Roasters', my_vote: 'yes', partner_voted: true, matched: true },
  { item_id: '2', label: 'River Terrace', my_vote: null, partner_voted: true, matched: false },
  { item_id: '3', label: 'Late Bookshop', my_vote: 'yes', partner_voted: true, matched: false },
];

describe('Accord logic', () => {
  it('normalizes whitespace and case for duplicate checks', () => {
    expect(normalizeAccordLabel('  Corner   Roasters ')).toBe('corner roasters');
    expect(normalizeAccordLabel('CORNER ROASTERS')).toBe('corner roasters');
  });

  it('finds the next unvoted item index wrapping cleanly', () => {
    expect(getNextUnvotedIndex(ROWS, 0)).toBe(1);
    expect(getNextUnvotedIndex(ROWS, 2)).toBe(1);
    expect(getNextUnvotedIndex([], 0)).toBe(0);
  });

  it('counts voted items and includes only strict mutual matches', () => {
    const summary = summarizeAccordResults(ROWS);
    expect(summary.total).toBe(3);
    expect(summary.votedCount).toBe(2);
    expect(summary.matches.map((m) => m.item_id)).toEqual(['1']);
  });
});

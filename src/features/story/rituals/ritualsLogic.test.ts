import { describe, expect, it } from 'vitest';
import {
  getHourInCoupleTimezone,
  getMondayWeekStartIso,
  isEveningInCoupleTimezone,
} from './ritualsLogic';

describe('rituals logic', () => {
  it('computes ISO Monday week_start for any day of the week', () => {
    expect(getMondayWeekStartIso('2026-12-20')).toBe('2026-12-14'); // Sunday
    expect(getMondayWeekStartIso('2026-12-14')).toBe('2026-12-14'); // Monday
    expect(getMondayWeekStartIso('2026-12-16')).toBe('2026-12-14'); // Wednesday
    expect(getMondayWeekStartIso('2027-01-01')).toBe('2026-12-28'); // Crosses year boundary
  });

  it('detects the 20:00 evening window in the couple timezone', () => {
    // 2026-12-20T14:00:00Z is 20:00 in Asia/Dhaka (+06:00) and 09:00 in America/New_York (-05:00)
    const ms = Date.parse('2026-12-20T14:00:00Z');
    expect(getHourInCoupleTimezone(ms, 'Asia/Dhaka')).toBe(20);
    expect(isEveningInCoupleTimezone(ms, 'Asia/Dhaka')).toBe(true);
    expect(getHourInCoupleTimezone(ms, 'America/New_York')).toBe(9);
    expect(isEveningInCoupleTimezone(ms, 'America/New_York')).toBe(false);

    // 19:59 in Asia/Dhaka is before the evening window
    expect(isEveningInCoupleTimezone(Date.parse('2026-12-20T13:59:00Z'), 'Asia/Dhaka')).toBe(false);
  });
});

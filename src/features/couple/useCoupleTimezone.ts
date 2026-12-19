import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import {
  DEFAULT_COUPLE_TIMEZONE,
  getTodayIsoInTimezone,
  resolveCoupleTimezone,
} from '../../lib/dates';

const FALLBACK_TIMEZONES: string[] = [
  'Asia/Dhaka',
  'UTC',
  'Asia/Kolkata',
  'Asia/Karachi',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Asia/Dubai',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Toronto',
  'Australia/Sydney',
  'Pacific/Auckland',
];

async function fetchCoupleTimezone(coupleId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('couples')
    .select('timezone')
    .eq('id', coupleId)
    .maybeSingle();

  if (error) return null;
  const row = data as { timezone?: string | null } | null;
  return resolveCoupleTimezone(row?.timezone);
}

export function getAvailableTimezones(currentTimezone?: string): string[] {
  let supported: string[] = [];
  if (typeof Intl.supportedValuesOf === 'function') {
    try {
      supported = Intl.supportedValuesOf('timeZone').filter(
        (tz) => !tz.startsWith('posix/') && !tz.startsWith('right/')
      );
    } catch {
      supported = [];
    }
  }
  const base = supported.length > 0 ? supported : FALLBACK_TIMEZONES;
  const set = new Set<string>(base);
  set.add(DEFAULT_COUPLE_TIMEZONE);
  if (currentTimezone && currentTimezone.trim()) {
    set.add(currentTimezone.trim());
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export interface UpdateTimezoneResult {
  timezone: string | null;
  error: string | null;
}

interface StoredTimezone {
  coupleId: string;
  timezone: string;
}

export function useCoupleTimezone(coupleId: string | null) {
  const [stored, setStored] = useState<StoredTimezone | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());

  const timezone =
    coupleId && stored?.coupleId === coupleId
      ? stored.timezone
      : DEFAULT_COUPLE_TIMEZONE;

  const todayIso = getTodayIsoInTimezone(timezone, now);

  const refreshClock = useCallback(() => {
    setNow(new Date());
  }, []);

  const refreshTimezone = useCallback(async () => {
    if (!coupleId) return;
    const resolved = await fetchCoupleTimezone(coupleId);
    if (resolved !== null) {
      setStored({ coupleId, timezone: resolved });
    }
  }, [coupleId]);

  useEffect(() => {
    if (!coupleId) return;
    const activeCoupleId = coupleId;
    let active = true;

    void fetchCoupleTimezone(activeCoupleId).then((resolved) => {
      if (active && resolved !== null) {
        setStored({ coupleId: activeCoupleId, timezone: resolved });
      }
    });

    function handleFocus() {
      setNow(new Date());
      void fetchCoupleTimezone(activeCoupleId).then((resolved) => {
        if (active && resolved !== null) {
          setStored({ coupleId: activeCoupleId, timezone: resolved });
        }
      });
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        setNow(new Date());
        void fetchCoupleTimezone(activeCoupleId).then((resolved) => {
          if (active && resolved !== null) {
            setStored({ coupleId: activeCoupleId, timezone: resolved });
          }
        });
      }
    }

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      active = false;
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [coupleId]);

  const updateTimezone = useCallback(
    async (nextTimezone: string): Promise<UpdateTimezoneResult> => {
      if (!coupleId) {
        return { timezone: null, error: 'Not in a couple space' };
      }
      const { data, error } = await supabase.rpc('set_couple_timezone', {
        p_timezone: nextTimezone,
      });
      if (error) {
        return { timezone: null, error: error.message };
      }
      const saved =
        typeof data === 'string' && data.trim()
          ? data.trim()
          : resolveCoupleTimezone(nextTimezone);
      setStored({ coupleId, timezone: saved });
      setNow(new Date());
      return { timezone: saved, error: null };
    },
    [coupleId]
  );

  return {
    timezone,
    todayIso,
    refreshClock,
    refreshTimezone,
    updateTimezone,
  };
}

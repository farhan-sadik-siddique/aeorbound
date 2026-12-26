import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { SIGNAL_PRESETS } from '../data/prompts';
import type { PartnerManualSection, SparkEvent } from '../types';

export function useRealtimeSignals(
  coupleId: string | null,
  userId: string | null,
  onSparkReceived: (incoming: SparkEvent) => void
) {
  const [takeoverSpark, setTakeoverSpark] = useState<SparkEvent | null>(null);
  const [takeoverCareTips, setTakeoverCareTips] = useState<string[]>([]);

  useEffect(() => {
    if (!coupleId || !userId) return;

    const channel = supabase
      .channel(`signals-${coupleId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'sparks',
          filter: `couple_id=eq.${coupleId}`,
        },
        async (payload) => {
          const incoming = payload.new as SparkEvent;
          onSparkReceived(incoming);

          if (incoming.sender_id !== userId) {
            setTakeoverSpark(incoming);
            const preset = SIGNAL_PRESETS.find((p) => p.key === incoming.spark_key);
            if (preset?.showCareManual) {
              const { data } = await supabase
                .from('partner_manuals')
                .select('*')
                .eq('owner_id', incoming.sender_id)
                .in('section_key', ['what_helps', 'when_low']);
              const tips = ((data || []) as PartnerManualSection[]).flatMap((s) => s.items);
              setTakeoverCareTips(tips);
            } else {
              setTakeoverCareTips([]);
            }
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [coupleId, userId, onSparkReceived]);

  return {
    takeoverSpark,
    takeoverCareTips,
    dismissTakeover: () => setTakeoverSpark(null),
  };
}

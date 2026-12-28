import { useEffect, useState } from 'react';
import { Calendar } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { TimelineFeedRow } from '../../types';
import { Card } from '../../ui';

interface OnThisDayCardProps {
  todayIso: string;
}

const KIND_LABELS: Record<string, string> = {
  entry: 'Entry',
  milestone: 'Special day',
  letter: 'Letter',
  bucket: 'Bucket list',
  promise: 'Promise',
  fund: 'Fund reached',
};

/** Quiet card rendered on Home only when earlier years have matching items. */
export function OnThisDayCard({ todayIso }: OnThisDayCardProps) {
  const [items, setItems] = useState<TimelineFeedRow[]>([]);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data, error } = await supabase.rpc('on_this_day', { p_date: todayIso });
      if (!active || error || !data) return;
      setItems(data);
    }
    void load();
    return () => {
      active = false;
    };
  }, [todayIso]);

  if (items.length === 0) return null;

  return (
    <Card className="space-y-3 border-line p-4 sm:p-5">
      <p className="text-xs font-medium text-accent flex items-center gap-1.5">
        <Calendar className="w-3.5 h-3.5 shrink-0" /> On this day
      </p>
      <ul className="space-y-2">
        {items.map((item) => (
          <li
            key={`${item.kind}-${item.ref_id}`}
            className="surface-raised rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
          >
            <div className="min-w-0 space-y-0.5">
              <p className="text-fg font-medium break-words">{item.title}</p>
              <p className="text-[11px] text-muted break-words">
                {KIND_LABELS[item.kind] ?? item.kind}
              </p>
            </div>
            <span className="text-[11px] text-accent tabular-nums px-2 py-0.5 rounded-full bg-surface border border-line shrink-0">
              {item.item_date.slice(0, 4)}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

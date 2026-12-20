import { useEffect, useState } from 'react';
import { Calendar } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { TimelineFeedRow } from '../../types/stage23';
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
    <Card className="space-y-2.5 border-line">
      <p className="text-xs text-accent flex items-center gap-1.5">
        <Calendar className="w-3.5 h-3.5" /> On this day
      </p>
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={`${item.kind}-${item.ref_id}`} className="text-xs">
            <span className="text-muted tabular-nums">{item.item_date.slice(0, 4)}</span>
            <span className="text-muted"> · {KIND_LABELS[item.kind] ?? item.kind} · </span>
            <span className="text-fg font-medium">{item.title}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

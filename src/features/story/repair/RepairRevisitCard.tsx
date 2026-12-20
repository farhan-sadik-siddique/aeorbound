import { useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import type { RepairThreadRow } from '../../../types/stage23';
import { Button, Card } from '../../../ui';
import { isRevisitDue } from './repairMachine';

interface RepairRevisitCardProps {
  coupleId: string;
  todayIso: string;
  onOpenRepair: () => void;
}

/**
 * Quiet Home card shown only when an agreed Repair thread has reached its revisit date.
 * Lives inside src/features/story/repair/ and is mounted from App.tsx via a slot prop
 * so Home never imports from the Repair feature.
 */
export function RepairRevisitCard({
  coupleId,
  todayIso,
  onOpenRepair,
}: RepairRevisitCardProps) {
  const [dueThread, setDueThread] = useState<RepairThreadRow | null>(null);

  useEffect(() => {
    let active = true;
    async function checkDue() {
      const { data, error } = await supabase
        .from('repair_threads')
        .select('*')
        .eq('couple_id', coupleId)
        .eq('status', 'agreed')
        .lte('revisit_on', todayIso)
        .limit(1)
        .maybeSingle();

      if (!active || error || !data) {
        if (active) setDueThread(null);
        return;
      }

      const row = data as RepairThreadRow;
      setDueThread(isRevisitDue(row, todayIso) ? row : null);
    }

    void checkDue();
    return () => {
      active = false;
    };
  }, [coupleId, todayIso]);

  if (!dueThread) return null;

  return (
    <Card className="space-y-2.5">
      <p className="text-xs text-accent">Repair revisit</p>
      <p className="text-xs text-fg leading-relaxed">
        An agreed step is due to check in on ({dueThread.revisit_on}).
      </p>
      <Button type="button" variant="secondary" onClick={onOpenRepair}>
        Open repair
      </Button>
    </Card>
  );
}

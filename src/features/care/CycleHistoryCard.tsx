import { Trash2 } from 'lucide-react';
import type { CycleEvent } from '../../types';

interface CycleHistoryCardProps {
  cycleEvents: CycleEvent[];
  myUserId: string;
  onDelete: (id: string) => void;
}

export function CycleHistoryCard({
  cycleEvents,
  myUserId,
  onDelete,
}: CycleHistoryCardProps) {
  if (cycleEvents.length === 0) return null;

  return (
    <div className="surface-card rounded-2xl p-4 space-y-2">
      <p className="text-xs text-accent">
        Logged cycle dates
      </p>
      {cycleEvents.slice(0, 6).map((ce) => (
        <div
          key={ce.id}
          className="flex items-center justify-between text-xs bg-raised border border-line rounded-xl px-3 py-2"
        >
          <div>
            <span className="text-fg font-medium tabular-nums">{ce.start_date}</span>
            {ce.flow && (
              <span className="ml-2 text-xs text-accent">
                {ce.flow}
              </span>
            )}
            {ce.notes && (
              <p className="text-xs text-muted">{ce.notes}</p>
            )}
          </div>
          {ce.owner_id === myUserId && (
            <button
              type="button"
              onClick={() => onDelete(ce.id)}
              aria-label={`Delete cycle entry ${ce.start_date}`}
              className="min-w-[44px] min-h-[44px] -my-2 -mr-2 flex items-center justify-center text-muted hover:text-fg cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

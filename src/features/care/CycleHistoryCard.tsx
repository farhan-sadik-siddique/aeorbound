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
    <div className="surface-card rounded-2xl p-4 space-y-2.5">
      <p className="text-xs font-medium text-accent">
        Logged cycle dates
      </p>
      {cycleEvents.slice(0, 6).map((ce) => (
        <div
          key={ce.id}
          className="flex items-center justify-between gap-2 text-xs surface-raised rounded-xl px-3 py-2.5"
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-fg font-medium tabular-nums">{ce.start_date}</span>
              {ce.flow && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-surface border border-line text-accent capitalize">
                  {ce.flow}
                </span>
              )}
            </div>
            {ce.notes && (
              <p className="text-xs text-muted mt-0.5 break-words">{ce.notes}</p>
            )}
          </div>
          {ce.owner_id === myUserId && (
            <button
              type="button"
              onClick={() => onDelete(ce.id)}
              aria-label={`Delete cycle entry ${ce.start_date}`}
              className="min-w-[44px] min-h-[44px] -my-2 -mr-2 flex items-center justify-center text-muted hover:text-fg cursor-pointer tactile-press shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

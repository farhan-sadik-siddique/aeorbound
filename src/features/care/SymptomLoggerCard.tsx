import { Check, Droplets } from 'lucide-react';
import { SYMPTOM_TAGS } from '../../data/prompts';
import type { SymptomLog } from '../../types';

interface SymptomLoggerCardProps {
  todayTags: string[];
  symptomSaved: boolean;
  symptoms: SymptomLog[];
  onToggleTag: (tag: string) => void;
  onSave: () => void;
}

export function SymptomLoggerCard({
  todayTags,
  symptomSaved,
  symptoms,
  onToggleTag,
  onSave,
}: SymptomLoggerCardProps) {
  return (
    <div className="surface-card rounded-2xl p-4 sm:p-5">
      <p className="text-xs font-medium text-accent mb-2.5 flex items-center gap-1.5">
        <Droplets className="w-3.5 h-3.5 shrink-0" /> Today&apos;s symptoms
      </p>
      <div className="flex flex-wrap gap-2 mb-3.5">
        {SYMPTOM_TAGS.map((tag) => {
          const active = todayTags.includes(tag);
          return (
            <button
              key={tag}
              type="button"
              onClick={() => onToggleTag(tag)}
              className={`min-h-[38px] px-3 py-1.5 rounded-full text-xs border tactile-press cursor-pointer ${
                active
                  ? 'btn-primary font-semibold'
                  : 'bg-raised border-line text-fg hover:border-accent'
              }`}
            >
              {tag}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={onSave}
        className="w-full min-h-[44px] py-2.5 rounded-xl btn-secondary text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
      >
        {symptomSaved ? (
          <>
            <Check className="w-3.5 h-3.5 text-accent" /> Saved
          </>
        ) : (
          'Save symptoms'
        )}
      </button>

      {symptoms.length > 0 && (
        <div className="mt-4 pt-3 border-t border-line space-y-2">
          <p className="text-xs text-muted">
            Recent logs
          </p>
          {symptoms.slice(0, 4).map((s) => (
            <div
              key={s.id}
              className="text-xs surface-raised rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-muted"
            >
              <span className="text-accent tabular-nums shrink-0">{s.log_date}</span>
              <span className="truncate text-fg">{s.symptoms.join(', ') || 'No tags'}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

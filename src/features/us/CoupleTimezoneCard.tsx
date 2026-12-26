import { useState } from 'react';
import { Check, Clock } from 'lucide-react';
import { useI18n } from '../../i18n';
import {
  getAvailableTimezones,
  type UpdateTimezoneResult,
} from '../couple/useCoupleTimezone';

interface CoupleTimezoneCardProps {
  coupleTimezone: string;
  todayIso: string;
  onUpdateTimezone: (timezone: string) => Promise<UpdateTimezoneResult>;
}

export function CoupleTimezoneCard({
  coupleTimezone,
  todayIso,
  onUpdateTimezone,
}: CoupleTimezoneCardProps) {
  const { t, formatDate } = useI18n();
  const [tzDraft, setTzDraft] = useState<string | null>(null);
  const [tzSaving, setTzSaving] = useState(false);
  const [tzSaved, setTzSaved] = useState(false);
  const [tzError, setTzError] = useState<string | null>(null);

  const selectedTimezone = tzDraft ?? coupleTimezone;
  const timezoneOptions = getAvailableTimezones(selectedTimezone);

  async function handleSaveTimezone(e: React.FormEvent) {
    e.preventDefault();
    const targetTimezone = tzDraft ?? coupleTimezone;
    setTzSaving(true);
    setTzError(null);
    setTzSaved(false);
    const result = await onUpdateTimezone(targetTimezone);
    setTzSaving(false);
    if (result.error) {
      setTzError(result.error);
      return;
    }
    setTzDraft(null);
    setTzSaved(true);
    window.setTimeout(() => setTzSaved(false), 1800);
  }

  return (
    <form onSubmit={handleSaveTimezone} className="surface-card rounded-2xl p-4 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-accent flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5" /> {t('us.timezoneTitle')}
        </p>
        <span className="text-xs text-muted tabular-nums">
          {t('us.todayLabel', { date: formatDate(todayIso) })}
        </span>
      </div>
      <p className="text-xs text-muted">{t('us.timezoneHelp')}</p>
      <div className="flex gap-2">
        <select
          aria-label={t('us.timezoneTitle')}
          value={selectedTimezone}
          onChange={(e) => {
            setTzDraft(e.target.value);
            setTzSaved(false);
            setTzError(null);
          }}
          className="flex-1 min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
        >
          {timezoneOptions.map((tz) => (
            <option key={tz} value={tz}>
              {tz}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={tzSaving}
          className="min-h-[44px] btn-primary px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
        >
          {tzSaved ? (
            <>
              <Check className="w-3.5 h-3.5" /> {t('common.saved')}
            </>
          ) : tzSaving ? (
            t('common.saving')
          ) : (
            t('common.save')
          )}
        </button>
      </div>
      {tzError && (
        <p
          role="alert"
          className="text-xs text-fg bg-accent-alt border border-line rounded-xl px-3 py-2"
        >
          {tzError}
        </p>
      )}
    </form>
  );
}

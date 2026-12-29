import { toBengaliDigits, useI18n } from '../../i18n';
import type { AnniversaryBreakdown } from './anniversaryMath';
import './livingCounter.css';

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

function RollingDigit({ digit, useBn }: { digit: string; useBn: boolean }) {
  const num = Number.parseInt(digit, 10);
  if (!Number.isFinite(num) || num < 0 || num > 9) {
    return <span>{digit}</span>;
  }
  return (
    <span className="lc-digit-window" aria-hidden="true">
      <span
        className="lc-digit-track"
        style={{ transform: `translateY(-${num * 10}%)` }}
      >
        {DIGITS.map((d) => (
          <span key={d} className="lc-digit-cell">
            {useBn ? toBengaliDigits(d) : d}
          </span>
        ))}
      </span>
    </span>
  );
}

function RollingNumber({ value, padTwo = false }: { value: number; padTwo?: boolean }) {
  const { language, bengaliDigits } = useI18n();
  const useBn = language === 'bn' && bengaliDigits;
  const raw = padTwo ? String(Math.max(0, Math.floor(value))).padStart(2, '0') : String(Math.max(0, Math.floor(value)));
  const spoken = useBn ? toBengaliDigits(raw) : raw;

  return (
    <span className="inline-flex items-baseline tabular-nums" aria-label={spoken}>
      {raw.split('').map((ch, idx) => (
        <RollingDigit key={`${idx}-${raw.length}`} digit={ch} useBn={useBn} />
      ))}
    </span>
  );
}

export interface LivingCounterProps {
  breakdown: AnniversaryBreakdown;
}

/**
 * Custom bilingual CSS rolling-digit counter wired to Aeorbound's `toBengaliDigits`.
 * Only displays H:M:S when `hasExactStartTime` is true (never fabricates a clock time).
 */
export function LivingCounter({ breakdown }: LivingCounterProps) {
  const { t, language, bengaliDigits } = useI18n();
  const formatInt = (n: number) =>
    language === 'bn' && bengaliDigits ? toBengaliDigits(String(n)) : String(n);

  return (
    <div role="timer" aria-live="off" className="w-full space-y-2.5">
      <div className="grid grid-cols-3 gap-2 max-w-[280px] mx-auto">
        <div className="surface-raised rounded-xl px-2 py-2.5 text-center">
          <span className="font-display text-3xl sm:text-4xl font-semibold text-fg leading-none">
            <RollingNumber value={breakdown.years} />
          </span>
          <span className="block text-[10px] uppercase tracking-wide text-muted mt-1">
            {breakdown.years === 1 ? t('home.counter.year') : t('home.counter.years')}
          </span>
        </div>
        <div className="surface-raised rounded-xl px-2 py-2.5 text-center">
          <span className="font-display text-3xl sm:text-4xl font-semibold text-fg leading-none">
            <RollingNumber value={breakdown.months} />
          </span>
          <span className="block text-[10px] uppercase tracking-wide text-muted mt-1">
            {breakdown.months === 1 ? t('home.counter.month') : t('home.counter.months')}
          </span>
        </div>
        <div className="surface-raised rounded-xl px-2 py-2.5 text-center">
          <span className="font-display text-3xl sm:text-4xl font-semibold text-fg leading-none">
            <RollingNumber value={breakdown.days} />
          </span>
          <span className="block text-[10px] uppercase tracking-wide text-muted mt-1">
            {breakdown.days === 1 ? t('home.counter.day') : t('home.counter.days')}
          </span>
        </div>
      </div>

      {breakdown.hasExactStartTime &&
        breakdown.hours !== null &&
        breakdown.minutes !== null &&
        breakdown.seconds !== null && (
          <p className="text-xs text-muted tabular-nums inline-flex items-baseline justify-center gap-1">
            <RollingNumber value={breakdown.hours} padTwo />
            <span>{t('home.counter.hourShort')}</span>
            <RollingNumber value={breakdown.minutes} padTwo />
            <span>{t('home.counter.minShort')}</span>
            <RollingNumber value={breakdown.seconds} padTwo />
            <span>{t('home.counter.secShort')}</span>
          </p>
        )}

      <p className="text-[11px] text-muted tabular-nums break-words">
        {t('home.counter.nextAnniversary', {
          days: formatInt(breakdown.daysUntilNextAnniversary),
          date: breakdown.nextAnniversaryIso,
        })}
        {breakdown.nextMilestoneDays !== null && breakdown.daysUntilNextMilestone !== null && (
          <>
            {' · '}
            {t('home.counter.nextMilestone', {
              milestone: formatInt(breakdown.nextMilestoneDays),
              days: formatInt(breakdown.daysUntilNextMilestone),
            })}
          </>
        )}
      </p>
    </div>
  );
}

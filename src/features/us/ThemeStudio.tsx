import { useState } from 'react';
import { Check, Palette } from 'lucide-react';
import { useI18n } from '../../i18n';
import {
  applyThemeToDocument,
  normalizeThemePreference,
  saveThemePreferences,
  storeThemePrefsLocally,
  type ResolvedTheme,
  type ThemePreference,
} from '../../lib/theme';
import type { Profile } from '../../types';

interface ThemeStudioProps {
  me: Profile;
  onProfileUpdated: (next: Profile) => void;
}

const THEME_SWATCH_OPTIONS: ReadonlyArray<{
  id: ResolvedTheme;
  labelKey: 'us.themeNocturne' | 'us.themeVellum' | 'us.themeVerdigris' | 'us.themeEmber';
  descKey:
    | 'us.themeNocturneDesc'
    | 'us.themeVellumDesc'
    | 'us.themeVerdigrisDesc'
    | 'us.themeEmberDesc';
}> = [
  { id: 'nocturne', labelKey: 'us.themeNocturne', descKey: 'us.themeNocturneDesc' },
  { id: 'vellum', labelKey: 'us.themeVellum', descKey: 'us.themeVellumDesc' },
  { id: 'verdigris', labelKey: 'us.themeVerdigris', descKey: 'us.themeVerdigrisDesc' },
  { id: 'ember', labelKey: 'us.themeEmber', descKey: 'us.themeEmberDesc' },
];

export function ThemeStudio({ me, onProfileUpdated }: ThemeStudioProps) {
  const { t } = useI18n();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentTheme: ThemePreference = normalizeThemePreference(me.theme);
  const currentGrain = Boolean(me.paper_grain);

  async function persist(nextTheme: ThemePreference, nextGrain: boolean) {
    setSaving(true);
    setErrorMsg(null);
    setSaved(false);
    // Apply immediately so the user sees instant visual feedback even offline.
    storeThemePrefsLocally(nextTheme, nextGrain);
    applyThemeToDocument(nextTheme, nextGrain);

    const res = await saveThemePreferences(me.id, {
      theme: nextTheme,
      paper_grain: nextGrain,
    });
    setSaving(false);
    if (res.error) {
      setErrorMsg(t('us.themeError'));
      return;
    }
    onProfileUpdated({ ...me, theme: nextTheme, paper_grain: nextGrain });
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  }

  return (
    <section className="surface-card rounded-2xl p-4 space-y-3" aria-labelledby="theme-studio-heading">
      <div className="space-y-1">
        <p
          id="theme-studio-heading"
          className="text-xs text-accent flex items-center gap-1.5 font-medium"
        >
          <Palette className="w-3.5 h-3.5" /> {t('us.themeTitle')}
        </p>
        <p className="text-xs text-muted">{t('us.themeBody')}</p>
      </div>

      <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label={t('us.themeTitle')}>
        {THEME_SWATCH_OPTIONS.map((opt) => {
          const active = currentTheme === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={saving}
              onClick={() => void persist(opt.id, currentGrain)}
              data-theme={opt.id}
              className={`min-h-[64px] rounded-xl p-2.5 text-left transition cursor-pointer disabled:opacity-60 border bg-page text-fg ${
                active ? 'border-accent ring-1 ring-accent' : 'border-line hover:border-accent'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm text-fg break-words">
                  {t(opt.labelKey)}
                </span>
                <span className="flex items-center gap-1 shrink-0" aria-hidden="true">
                  <span className="w-2.5 h-2.5 rounded-full bg-accent border border-line" />
                  <span className="w-2.5 h-2.5 rounded-full bg-accent-alt border border-line" />
                </span>
              </div>
              <p className="text-[11px] text-muted mt-1 break-words">{t(opt.descKey)}</p>
            </button>
          );
        })}

        <button
          type="button"
          role="radio"
          aria-checked={currentTheme === 'system'}
          disabled={saving}
          onClick={() => void persist('system', currentGrain)}
          className={`col-span-2 min-h-[48px] rounded-xl px-3 py-2 text-left transition cursor-pointer disabled:opacity-60 border bg-raised text-fg flex items-center justify-between gap-2 ${
            currentTheme === 'system'
              ? 'border-accent ring-1 ring-accent'
              : 'border-line hover:border-accent'
          }`}
        >
          <span className="min-w-0">
            <span className="block text-xs font-semibold text-fg">{t('us.themeSystem')}</span>
            <span className="block text-[11px] text-muted">{t('us.themeSystemDesc')}</span>
          </span>
          {currentTheme === 'system' && <Check className="w-4 h-4 text-accent shrink-0" />}
        </button>
      </div>

      <label className="flex items-center justify-between gap-3 min-h-[44px] text-xs text-fg cursor-pointer pt-1 border-t border-line">
        <span>{t('us.paperGrainLabel')}</span>
        <input
          type="checkbox"
          checked={currentGrain}
          disabled={saving}
          onChange={(e) => void persist(currentTheme, e.target.checked)}
          className="w-5 h-5 accent-accent cursor-pointer"
        />
      </label>

      {saved && (
        <p role="status" className="text-xs text-accent flex items-center gap-1">
          <Check className="w-3.5 h-3.5" /> {t('us.themeSaved')}
        </p>
      )}
      {errorMsg && (
        <p
          role="alert"
          className="text-xs text-fg bg-accent-alt border border-line rounded-xl px-3 py-2"
        >
          {errorMsg}
        </p>
      )}
    </section>
  );
}

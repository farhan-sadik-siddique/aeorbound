import { useState } from 'react';
import { Check, Globe } from 'lucide-react';
import { normalizeLanguage, saveLanguagePreferences, useI18n, type Language } from '../../i18n';
import type { Profile } from '../../types';

interface LanguagePrefsCardProps {
  me: Profile;
  onProfileUpdated: (p: Profile) => void;
}

export function LanguagePrefsCard({
  me,
  onProfileUpdated,
}: LanguagePrefsCardProps) {
  const { t } = useI18n();
  const [langSaving, setLangSaving] = useState(false);
  const [langSaved, setLangSaved] = useState(false);
  const [langError, setLangError] = useState<string | null>(null);

  return (
    <section className="surface-card rounded-2xl p-4 space-y-2.5">
      <p className="text-xs text-accent flex items-center gap-1.5">
        <Globe className="w-3.5 h-3.5" /> {t('us.languageTitle')}
      </p>
      <p className="text-xs text-muted">{t('us.languageBody')}</p>
      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-page border border-line">
        {(['en', 'bn'] as const).map((langOption: Language) => {
          const active = normalizeLanguage(me.language) === langOption;
          return (
            <button
              key={langOption}
              type="button"
              disabled={langSaving}
              onClick={async () => {
                if (active) return;
                setLangSaving(true);
                setLangError(null);
                setLangSaved(false);
                const res = await saveLanguagePreferences(me.id, {
                  language: langOption,
                  bengali_digits: Boolean(me.bengali_digits),
                });
                setLangSaving(false);
                if (res.error) {
                  setLangError(t('us.languageError'));
                  return;
                }
                onProfileUpdated({ ...me, language: langOption });
                setLangSaved(true);
                window.setTimeout(() => setLangSaved(false), 1800);
              }}
              aria-pressed={active}
              className={`min-h-[44px] rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                active ? 'btn-primary' : 'text-muted hover:text-fg'
              }`}
            >
              {langOption === 'en' ? t('us.languageEnglish') : t('us.languageBengali')}
            </button>
          );
        })}
      </div>
      {normalizeLanguage(me.language) === 'bn' && (
        <>
          <label className="flex items-center justify-between gap-3 min-h-[44px] text-xs text-fg cursor-pointer">
            <span>{t('us.bengaliDigitsLabel')}</span>
            <input
              type="checkbox"
              checked={Boolean(me.bengali_digits)}
              disabled={langSaving}
              onChange={async (e) => {
                const nextDigits = e.target.checked;
                setLangSaving(true);
                setLangError(null);
                setLangSaved(false);
                const res = await saveLanguagePreferences(me.id, {
                  language: normalizeLanguage(me.language),
                  bengali_digits: nextDigits,
                });
                setLangSaving(false);
                if (res.error) {
                  setLangError(t('us.languageError'));
                  return;
                }
                onProfileUpdated({ ...me, bengali_digits: nextDigits });
                setLangSaved(true);
                window.setTimeout(() => setLangSaved(false), 1800);
              }}
              className="w-5 h-5 accent-accent cursor-pointer"
            />
          </label>
          <p className="text-xs text-muted bg-page border border-line rounded-xl px-3 py-2">
            {t('us.bengaliDraftNotice')}
          </p>
        </>
      )}
      {langSaved && (
        <p className="text-xs text-accent flex items-center gap-1">
          <Check className="w-3.5 h-3.5" /> {t('us.languageSaved')}
        </p>
      )}
      {langError && (
        <p
          role="alert"
          className="text-xs text-fg bg-accent-alt border border-line rounded-xl px-3 py-2"
        >
          {langError}
        </p>
      )}
    </section>
  );
}

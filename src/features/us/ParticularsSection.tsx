import { useState } from 'react';
import { AlertCircle, Check } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { knowMeToJson } from '../../lib/profileJson';
import type { KnowMeData, Profile } from '../../types';

const PARTICULARS_FIELDS: Array<{ key: keyof KnowMeData; label: string; placeholder: string }> = [
  { key: 'allergies', label: 'Allergies and things to avoid', placeholder: 'Peanuts, lilies, etc.' },
  { key: 'favorite_food', label: 'Go-to comfort food', placeholder: 'Kacchi, ramen, dark chocolate' },
  { key: 'coffee_order', label: 'Coffee or drink order', placeholder: 'Iced caramel latte, less ice' },
  { key: 'favorite_flowers', label: 'Favorite flowers', placeholder: 'White roses, sunflowers' },
  { key: 'favorite_color', label: 'Favorite colors', placeholder: 'Deep green, slate, ivory' },
  { key: 'comfort_movie_song', label: 'Comfort movie or song', placeholder: 'Title' },
  { key: 'love_language', label: 'Love language', placeholder: 'Quality time and words of affirmation' },
  { key: 'ring_size', label: 'Ring size', placeholder: 'For example, 6' },
  { key: 'clothing_size', label: 'Clothing size', placeholder: 'For example, M' },
  { key: 'shoe_size', label: 'Shoe size', placeholder: 'For example, EU 38' },
];

interface ParticularsSectionProps {
  me: Profile;
  partner: Profile | null;
  onProfileUpdated: (p: Profile) => void;
}

export function ParticularsSection({
  me,
  partner,
  onProfileUpdated,
}: ParticularsSectionProps) {
  const [knowOwner, setKnowOwner] = useState<'partner' | 'me'>(partner ? 'partner' : 'me');
  const [knowDraftOverride, setKnowDraftOverride] = useState<KnowMeData | null>(null);
  const [birthdayDraftOverride, setBirthdayDraftOverride] = useState<string | null>(null);
  const [knowSaved, setKnowSaved] = useState(false);

  const knowDraft = knowDraftOverride ?? me.know_me ?? {};
  const birthdayDraft = birthdayDraftOverride ?? me.birthday ?? '';

  async function handleSaveParticulars(e: React.FormEvent) {
    e.preventDefault();
    const { data, error } = await supabase
      .from('profiles')
      .update({
        birthday: birthdayDraft || null,
        know_me: knowMeToJson(knowDraft),
      })
      .eq('id', me.id)
      .select()
      .single();
    if (!error && data) {
      onProfileUpdated(data as Profile);
      setKnowDraftOverride(null);
      setBirthdayDraftOverride(null);
      setKnowSaved(true);
      window.setTimeout(() => setKnowSaved(false), 1800);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setKnowOwner('partner')}
          className={`min-h-[44px] py-2.5 rounded-xl text-xs font-semibold border cursor-pointer ${
            knowOwner === 'partner'
              ? 'bg-raised border-accent text-accent'
              : 'bg-surface border-line text-muted hover:text-fg'
          }`}
        >
          {partner ? `${partner.display_name}'s details` : "Partner's details"}
        </button>
        <button
          type="button"
          onClick={() => setKnowOwner('me')}
          className={`min-h-[44px] py-2.5 rounded-xl text-xs font-semibold border cursor-pointer ${
            knowOwner === 'me'
              ? 'bg-raised border-accent text-accent'
              : 'bg-surface border-line text-muted hover:text-fg'
          }`}
        >
          Edit mine ({me.display_name})
        </button>
      </div>

      {knowOwner === 'partner' ? (
        <div className="surface-card rounded-2xl p-5 space-y-3">
          {!partner ? (
            <p className="text-xs text-muted text-center">No partner linked yet.</p>
          ) : (
            <>
              {partner.know_me?.allergies && (
                <div className="rounded-xl bg-accent-alt border border-line p-3.5 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-fg shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs text-fg font-semibold">
                      Allergies and important notes
                    </p>
                    <p className="text-sm text-fg">{partner.know_me.allergies}</p>
                  </div>
                </div>
              )}

              {partner.birthday && (
                <div className="rounded-xl bg-raised border border-line px-3.5 py-2.5">
                  <p className="text-xs text-accent">Birthday</p>
                  <p className="text-sm text-fg tabular-nums">{partner.birthday}</p>
                </div>
              )}

              {PARTICULARS_FIELDS.filter((f) => f.key !== 'allergies').map((f) => {
                const val = partner.know_me?.[f.key];
                if (!val) return null;
                return (
                  <div key={f.key} className="rounded-xl bg-raised border border-line px-3.5 py-2.5">
                    <p className="text-xs text-accent">
                      {f.label}
                    </p>
                    <p className="text-sm text-fg">{val}</p>
                  </div>
                );
              })}

              {!partner.birthday &&
                Object.values(partner.know_me || {}).every((v) => !v) && (
                  <p className="text-xs text-muted text-center py-4">
                    {partner.display_name} has not filled out their details yet.
                  </p>
                )}
            </>
          )}
        </div>
      ) : (
        <form onSubmit={handleSaveParticulars} className="surface-card rounded-2xl p-5 space-y-3">
          <div>
            <label className="block text-xs text-accent mb-1">
              My birthday
            </label>
            <input
              type="date"
              value={birthdayDraft}
              onChange={(e) => setBirthdayDraftOverride(e.target.value)}
              className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
            />
          </div>
          {PARTICULARS_FIELDS.map((f) => (
            <div key={f.key}>
              <label className="block text-xs text-accent mb-1">
                {f.label}
              </label>
              <input
                type="text"
                value={knowDraft[f.key] || ''}
                onChange={(e) =>
                  setKnowDraftOverride((prev) => ({
                    ...(prev ?? me.know_me ?? {}),
                    [f.key]: e.target.value,
                  }))
                }
                placeholder={f.placeholder}
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
              />
            </div>
          ))}
          <button
            type="submit"
            className="w-full min-h-[44px] btn-primary rounded-xl py-3 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {knowSaved ? (
              <>
                <Check className="w-4 h-4" /> Saved
              </>
            ) : (
              'Save particulars'
            )}
          </button>
        </form>
      )}
    </div>
  );
}

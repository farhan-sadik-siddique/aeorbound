import { useState } from 'react';
import { Info, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { PartnerManualSection, Profile } from '../../types';

interface CareNotesViewProps {
  me: Profile;
  partner: Profile | null;
  manuals: PartnerManualSection[];
  onManualsChange: (next: PartnerManualSection[]) => void;
}

export function CareNotesView({
  me,
  partner,
  manuals,
  onManualsChange,
}: CareNotesViewProps) {
  const [manualDrafts, setManualDrafts] = useState<Record<string, string>>({});
  const [viewingOwner, setViewingOwner] = useState<'me' | 'partner'>('me');

  async function handleAddManualItem(sec: PartnerManualSection) {
    const text = (manualDrafts[sec.id] || '').trim();
    if (!text) return;
    const nextItems = [...sec.items, text];
    const { data, error } = await supabase
      .from('partner_manuals')
      .update({ items: nextItems, is_shared: true, updated_at: new Date().toISOString() })
      .eq('id', sec.id)
      .select()
      .single();
    if (!error && data) {
      onManualsChange(
        manuals.map((m) => (m.id === sec.id ? (data as PartnerManualSection) : m))
      );
      setManualDrafts((prev) => ({ ...prev, [sec.id]: '' }));
    }
  }

  async function handleRemoveManualItem(sec: PartnerManualSection, idx: number) {
    const nextItems = sec.items.filter((_, i) => i !== idx);
    const { data, error } = await supabase
      .from('partner_manuals')
      .update({ items: nextItems, updated_at: new Date().toISOString() })
      .eq('id', sec.id)
      .select()
      .single();
    if (!error && data) {
      onManualsChange(
        manuals.map((m) => (m.id === sec.id ? (data as PartnerManualSection) : m))
      );
    }
  }

  const displayedManuals = manuals.filter((m) =>
    viewingOwner === 'me' ? m.owner_id === me.id : m.owner_id !== me.id
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setViewingOwner('me')}
          className={`min-h-[44px] py-2.5 rounded-xl text-xs font-semibold border cursor-pointer ${
            viewingOwner === 'me'
              ? 'bg-raised border-accent text-accent'
              : 'bg-surface border-line text-muted hover:text-fg'
          }`}
        >
          My notes ({me.display_name})
        </button>
        <button
          type="button"
          onClick={() => setViewingOwner('partner')}
          className={`min-h-[44px] py-2.5 rounded-xl text-xs font-semibold border cursor-pointer ${
            viewingOwner === 'partner'
              ? 'bg-raised border-accent text-accent'
              : 'bg-surface border-line text-muted hover:text-fg'
          }`}
        >
          {partner ? `${partner.display_name}'s notes` : "Partner's notes"}
        </button>
      </div>

      <p className="text-xs text-muted flex items-start gap-1.5">
        <Info className="w-3.5 h-3.5 text-accent shrink-0 mt-0.5" />
        Items under &ldquo;What helps when I am overwhelmed&rdquo; appear when an Overwhelmed signal is sent.
      </p>

      {displayedManuals.length === 0 ? (
        <div className="surface-card rounded-2xl p-6 text-center text-xs text-muted">
          No care notes found yet.
        </div>
      ) : (
        displayedManuals.map((sec) => {
          const isMine = sec.owner_id === me.id;
          return (
            <div key={sec.id} className="surface-card rounded-2xl p-4 space-y-2.5">
              <h4 className="font-display text-xl text-fg font-semibold">
                {sec.title}
              </h4>
              {sec.items.length === 0 ? (
                <p className="text-xs text-muted italic">Nothing written yet.</p>
              ) : (
                <ul className="space-y-1.5">
                  {sec.items.map((item, idx) => (
                    <li
                      key={`${sec.id}-${idx}`}
                      className="flex items-start justify-between gap-2 text-xs bg-raised border border-line rounded-xl px-3 py-2 text-fg"
                    >
                      <span className="py-1">&bull; {item}</span>
                      {isMine && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveManualItem(sec, idx)}
                          aria-label={`Remove ${item}`}
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center text-muted hover:text-fg shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {isMine && (
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={manualDrafts[sec.id] || ''}
                    onChange={(e) =>
                      setManualDrafts((prev) => ({ ...prev, [sec.id]: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddManualItem(sec);
                      }
                    }}
                    placeholder="Add something helpful to remember"
                    className="flex-1 min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddManualItem(sec)}
                    className="min-h-[44px] btn-primary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}

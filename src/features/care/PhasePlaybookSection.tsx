import { useState } from 'react';
import { Edit3 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { phasePlaybooksToJson } from '../../lib/profileJson';
import { DEFAULT_PHASE_PLAYBOOKS } from '../../data/prompts';
import type { PhaseKey, PhasePlaybooks, Profile } from '../../types';

const PHASE_ORDER: PhaseKey[] = ['menstrual', 'follicular', 'ovulatory', 'luteal'];

interface PhasePlaybookSectionProps {
  me: Profile;
  partner: Profile | null;
  activePhase: PhaseKey | null;
  isIrregular: boolean;
  selectedPhase: PhaseKey;
  onSelectPhase: (phase: PhaseKey) => void;
  onProfileUpdated: (p: Profile) => void;
}

export function PhasePlaybookSection({
  me,
  partner,
  activePhase,
  isIrregular,
  selectedPhase,
  onSelectPhase,
  onProfileUpdated,
}: PhasePlaybookSectionProps) {
  const [editingPlaybook, setEditingPlaybook] = useState(false);
  const [pbVibe, setPbVibe] = useState('');
  const [pbCravings, setPbCravings] = useState('');
  const [pbHelps, setPbHelps] = useState('');
  const [pbAvoid, setPbAvoid] = useState('');

  // Merge playbooks (whichever partner has customized them, preferring non-empty)
  const mergedPlaybooks: PhasePlaybooks = {
    ...(partner?.phase_playbooks || {}),
    ...(me.phase_playbooks || {}),
  };

  function openPlaybookEditor(phase: PhaseKey) {
    const base = DEFAULT_PHASE_PLAYBOOKS[phase];
    const custom = mergedPlaybooks[phase];
    setPbVibe(custom?.vibe ?? base.vibe);
    setPbCravings(custom?.cravings ?? base.cravings);
    setPbHelps(custom?.helps ?? base.helps);
    setPbAvoid(custom?.avoid ?? base.avoid);
    setEditingPlaybook(true);
  }

  async function handleSavePlaybook(e: React.FormEvent) {
    e.preventDefault();
    const updated: PhasePlaybooks = {
      ...(me.phase_playbooks || {}),
      [selectedPhase]: {
        vibe: pbVibe.trim(),
        cravings: pbCravings.trim(),
        helps: pbHelps.trim(),
        avoid: pbAvoid.trim(),
      },
    };
    const { data, error } = await supabase
      .from('profiles')
      .update({ phase_playbooks: phasePlaybooksToJson(updated) })
      .eq('id', me.id)
      .select()
      .single();
    if (!error && data) {
      onProfileUpdated(data as Profile);
      setEditingPlaybook(false);
    }
  }

  const currentPhaseInfo = DEFAULT_PHASE_PLAYBOOKS[selectedPhase];
  const currentCustom = mergedPlaybooks[selectedPhase];

  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        {PHASE_ORDER.map((pk) => {
          const info = DEFAULT_PHASE_PLAYBOOKS[pk];
          const isCurrent = activePhase === pk && !isIrregular;
          const isSelected = selectedPhase === pk;
          return (
            <button
              key={pk}
              type="button"
              onClick={() => {
                onSelectPhase(pk);
                setEditingPlaybook(false);
              }}
              className={`min-h-[44px] text-left rounded-xl p-3 border tactile-press cursor-pointer ${
                isSelected
                  ? 'bg-raised border-accent'
                  : 'bg-surface border-line hover:border-accent'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-semibold text-fg break-words">
                  {info.label.replace(' phase', '')}
                </span>
                {isCurrent && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-accent text-on-accent font-semibold shrink-0">
                    Now
                  </span>
                )}
              </div>
              <p className="text-[11px] text-muted mt-0.5 break-words">{info.daysHint}</p>
            </button>
          );
        })}
      </div>

      <div
        className={`surface-card rounded-2xl p-4 sm:p-5 border ${currentPhaseInfo.color}`}
      >
        <div className="flex items-center justify-between mb-3 gap-2">
          <div className="min-w-0">
            <h4 className="font-display text-xl sm:text-2xl text-fg font-semibold break-words">
              {currentPhaseInfo.label} notes
            </h4>
            <p className="text-xs text-muted break-words">
              Starting guide: tap edit to match the person&apos;s actual rhythm
            </p>
          </div>
          <button
            type="button"
            onClick={() => openPlaybookEditor(selectedPhase)}
            aria-label="Edit phase notes"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-raised border border-line flex items-center justify-center text-accent hover:border-accent cursor-pointer shrink-0 tactile-press"
          >
            <Edit3 className="w-4 h-4" />
          </button>
        </div>

        {editingPlaybook ? (
          <form onSubmit={handleSavePlaybook} className="space-y-2.5 text-xs">
            <div>
              <label className="text-accent block mb-1">How it usually feels</label>
              <input
                value={pbVibe}
                onChange={(e) => setPbVibe(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
              />
            </div>
            <div>
              <label className="text-accent block mb-1">Comfort foods and cravings</label>
              <input
                value={pbCravings}
                onChange={(e) => setPbCravings(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
              />
            </div>
            <div>
              <label className="text-accent block mb-1">What helps most</label>
              <input
                value={pbHelps}
                onChange={(e) => setPbHelps(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
              />
            </div>
            <div>
              <label className="text-accent block mb-1">What to avoid</label>
              <input
                value={pbAvoid}
                onChange={(e) => setPbAvoid(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
              />
            </div>
            <div className="flex gap-2 justify-end pt-1">
              <button
                type="button"
                onClick={() => setEditingPlaybook(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl btn-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] btn-primary px-4 py-2 rounded-xl font-semibold cursor-pointer"
              >
                Save notes
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-2.5 text-xs">
            <div className="rounded-xl bg-raised border border-line p-3">
              <p className="text-accent font-semibold mb-0.5">Rhythm</p>
              <p className="text-fg">
                {currentCustom?.vibe || currentPhaseInfo.vibe}
              </p>
            </div>
            <div className="rounded-xl bg-raised border border-line p-3">
              <p className="text-accent font-semibold mb-0.5">Cravings and comfort</p>
              <p className="text-fg">
                {currentCustom?.cravings || currentPhaseInfo.cravings}
              </p>
            </div>
            <div className="rounded-xl bg-raised border border-line p-3">
              <p className="text-accent font-semibold mb-0.5">What helps</p>
              <p className="text-fg">
                {currentCustom?.helps || currentPhaseInfo.helps}
              </p>
            </div>
            <div className="rounded-xl bg-raised border border-accent-alt p-3">
              <p className="text-fg font-semibold mb-0.5">What to avoid</p>
              <p className="text-muted">
                {currentCustom?.avoid || currentPhaseInfo.avoid}
              </p>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

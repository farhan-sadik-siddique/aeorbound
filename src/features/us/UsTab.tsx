import { useEffect, useState } from 'react';
import {
  Calendar,
  Gift,
  Lock,
  Plus,
  Trash2,
  Check,
  User,
  AlertCircle,
  LogOut,
  Shield,
  Clock,
  Download,
  Globe,
} from 'lucide-react';
import { normalizeLanguage, saveLanguagePreferences, useI18n, type Language } from '../../i18n';
import { supabase } from '../../lib/supabase';
import { knowMeToJson } from '../../lib/profileJson';
import { buildBackupPayload, getBackupFilename, type BackupVaultItem, type DecryptedVaultEntry } from '../../lib/backup';
import {
  activeKeySession,
  decryptVaultItem,
  encryptVaultItem,
} from '../../lib/crypto';
import { SecurityPanel } from './SecurityPanel';
import { ThemeStudio } from './ThemeStudio';
import { ModelCacheCard } from './ModelCacheCard';
import { NotificationsCard } from './NotificationsCard';
import {
  countdownTo,
  daysUntilNextOccurrence,
  getNextOccurrenceIso,
  padTwo,
} from '../../lib/dates';
import { useNowMs } from '../../lib/ticker';
import {
  getAvailableTimezones,
  type UpdateTimezoneResult,
} from '../couple/useCoupleTimezone';
import type {
  CheckIn,
  CoupleSettings,
  CouponItem,
  CycleEvent,
  DailyAnswer,
  KnowMeData,
  LoveJarNote,
  MilestoneItem,
  PartnerManualSection,
  Profile,
  SealedEnvelope,
  SealedLetterFull,
  SparkEvent,
  SymptomLog,
  EventRow,
  WheelOption,
  MonthlyReviewRow,
  WeeklyReflectionRow,
} from '../../types';

interface UsTabProps {
  coupleId: string;
  coupleTimezone: string;
  todayIso: string;
  onUpdateTimezone: (timezone: string) => Promise<UpdateTimezoneResult>;
  me: Profile;
  partner: Profile | null;
  onProfileUpdated: (p: Profile) => void;
  onOpenInsights: () => void;
  onOpenLibrary: () => void;
  onLeaveSpace: () => void;
  onSignOut: () => void;
}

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

export function UsTab({
  coupleId,
  coupleTimezone,
  todayIso,
  onUpdateTimezone,
  me,
  partner,
  onProfileUpdated,
  onOpenInsights,
  onOpenLibrary,
  onLeaveSpace,
  onSignOut,
}: UsTabProps) {
  const { t, formatDate } = useI18n();
  const [subTab, setSubTab] = useState<'days' | 'particulars' | 'drawer'>('days');
  const [langSaving, setLangSaving] = useState(false);
  const [langSaved, setLangSaved] = useState(false);
  const [langError, setLangError] = useState<string | null>(null);

  // Milestones
  const [milestones, setMilestones] = useState<MilestoneItem[]>([]);
  const [mTitle, setMTitle] = useState('');
  const [mDate, setMDate] = useState('');
  const [mCategory, setMCategory] = useState('anniversary');
  const [mRecurring, setMRecurring] = useState(true);

  // Particulars
  const [knowOwner, setKnowOwner] = useState<'partner' | 'me'>(partner ? 'partner' : 'me');
  const [knowDraft, setKnowDraft] = useState<KnowMeData>(me.know_me || {});
  const [birthdayDraft, setBirthdayDraft] = useState(me.birthday || '');
  const [knowSaved, setKnowSaved] = useState(false);

  // Private Drawer (owner-only in RLS; optionally E2EE when keys are unlocked)
  const [drawerItems, setDrawerItems] = useState<BackupVaultItem[]>([]);
  const [decryptedDrawer, setDecryptedDrawer] = useState<Map<string, DecryptedVaultEntry>>(
    () => new Map()
  );
  const [vTitle, setVTitle] = useState('');
  const [vBudget, setVBudget] = useState('');
  const [vOccasion, setVOccasion] = useState('');
  const [vNotes, setVNotes] = useState('');

  // Couple timezone selector (writes only via set_couple_timezone RPC)
  const [tzDraft, setTzDraft] = useState<string | null>(null);
  const [tzSaving, setTzSaving] = useState(false);
  const [tzSaved, setTzSaved] = useState(false);
  const [tzError, setTzError] = useState<string | null>(null);

  // One-click JSON backup export
  const [backupExporting, setBackupExporting] = useState(false);
  const [backupSaved, setBackupSaved] = useState(false);
  const [backupError, setBackupError] = useState<string | null>(null);

  useEffect(() => {
    setKnowDraft(me.know_me || {});
    setBirthdayDraft(me.birthday || '');
  }, [me]);

  useEffect(() => {
    void loadUsData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coupleId, me.id]);

  async function decryptDrawerRows(rows: ReadonlyArray<BackupVaultItem>) {
    const keys = activeKeySession.getKeys();
    if (!keys) {
      setDecryptedDrawer(new Map());
      return;
    }
    const next = new Map<string, DecryptedVaultEntry>();
    for (const row of rows) {
      if (!row.encrypted || !row.ciphertext || !row.nonce || !row.enc_version) continue;
      try {
        const pt = await decryptVaultItem(
          keys.vaultKey,
          { ciphertext: row.ciphertext, nonce: row.nonce, enc_version: row.enc_version },
          { itemId: row.id, ownerId: me.id }
        );
        next.set(row.id, pt);
      } catch {
        // Keep item locked in UI if decryption fails.
      }
    }
    setDecryptedDrawer(next);
  }

  async function loadUsData() {
    const [mRes, vRes] = await Promise.all([
      supabase
        .from('milestones')
        .select('*')
        .eq('couple_id', coupleId)
        .order('milestone_date', { ascending: true }),
      supabase
        .from('vault_items')
        .select('*')
        .eq('owner_id', me.id)
        .order('created_at', { ascending: false }),
    ]);

    if (mRes.data) setMilestones(mRes.data as MilestoneItem[]);
    if (vRes.data) {
      const items = vRes.data as BackupVaultItem[];
      setDrawerItems(items);
      await decryptDrawerRows(items);
    }
  }

  async function handleAddMilestone(e: React.FormEvent) {
    e.preventDefault();
    if (!mTitle.trim() || !mDate) return;
    const { data, error } = await supabase
      .from('milestones')
      .insert({
        couple_id: coupleId,
        created_by: me.id,
        title: mTitle.trim(),
        milestone_date: mDate,
        category: mCategory,
        recurring: mRecurring,
      })
      .select()
      .single();
    if (!error && data) {
      setMilestones((prev) => [...prev, data as MilestoneItem]);
      setMTitle('');
      setMDate('');
    }
  }

  async function handleDeleteMilestone(id: string) {
    await supabase.from('milestones').delete().eq('id', id);
    setMilestones((prev) => prev.filter((m) => m.id !== id));
  }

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
      setKnowSaved(true);
      window.setTimeout(() => setKnowSaved(false), 1800);
    }
  }

  async function handleAddDrawerItem(e: React.FormEvent) {
    e.preventDefault();
    if (!vTitle.trim()) return;
    const plaintext: DecryptedVaultEntry = {
      title: vTitle.trim(),
      link: null,
      budget: vBudget.trim() || null,
      occasion: vOccasion.trim() || null,
      notes: vNotes.trim() || null,
    };
    const keys = activeKeySession.getKeys();
    const res = keys
      ? await (async () => {
          const id = crypto.randomUUID();
          const enc = await encryptVaultItem(keys.vaultKey, plaintext, {
            itemId: id,
            ownerId: me.id,
          });
          return supabase
            .from('vault_items')
            .insert({
              id,
              owner_id: me.id,
              title: null,
              link: null,
              budget: null,
              occasion: null,
              notes: null,
              ciphertext: enc.ciphertext,
              nonce: enc.nonce,
              enc_version: enc.enc_version,
              encrypted: true,
            })
            .select()
            .single();
        })()
      : await supabase
          .from('vault_items')
          .insert({
            owner_id: me.id,
            title: plaintext.title,
            budget: plaintext.budget,
            occasion: plaintext.occasion,
            notes: plaintext.notes,
          })
          .select()
          .single();

    if (!res.error && res.data) {
      const inserted = res.data as BackupVaultItem;
      setDrawerItems((prev) => [inserted, ...prev]);
      if (inserted.encrypted) {
        setDecryptedDrawer((prev) => {
          const next = new Map(prev);
          next.set(inserted.id, plaintext);
          return next;
        });
      }
      setVTitle('');
      setVBudget('');
      setVOccasion('');
      setVNotes('');
    }
  }

  async function handleTogglePurchased(item: BackupVaultItem) {
    const { data, error } = await supabase
      .from('vault_items')
      .update({ purchased: !item.purchased })
      .eq('id', item.id)
      .select()
      .single();
    if (!error && data) {
      setDrawerItems((prev) => prev.map((v) => (v.id === item.id ? (data as BackupVaultItem) : v)));
    }
  }

  async function handleDeleteDrawerItem(id: string) {
    await supabase.from('vault_items').delete().eq('id', id);
    setDrawerItems((prev) => prev.filter((v) => v.id !== id));
    setDecryptedDrawer((prev) => {
      const next = new Map(prev);
      next.delete(id);
      return next;
    });
  }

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

  async function handleExportBackup() {
    setBackupExporting(true);
    setBackupError(null);
    setBackupSaved(false);
    try {
      const [
        settingsRes,
        profilesRes,
        milestonesRes,
        sparksRes,
        answersRes,
        checkinsRes,
        manualsRes,
        envelopesRes,
        notesRes,
        couponsRes,
        wheelRes,
        drawerRes,
        cyclesRes,
        symptomsRes,
        eventsRes,
        reflectionsRes,
        reviewsRes,
      ] = await Promise.all([
        supabase.from('couple_settings').select('*').eq('couple_id', coupleId),
        supabase
          .from('profiles')
          .select('id, display_name, birthday, timezone, cycle_module_enabled, irregular_cycle_mode, know_me, phase_playbooks'),
        supabase.from('milestones').select('*').eq('couple_id', coupleId),
        supabase.from('sparks').select('*').eq('couple_id', coupleId),
        supabase.from('daily_answers').select('*').eq('couple_id', coupleId),
        supabase.from('checkins').select('*'),
        supabase.from('partner_manuals').select('*'),
        supabase.rpc('get_sealed_letter_envelopes'),
        supabase.from('love_jar_notes').select('*').eq('couple_id', coupleId),
        supabase.from('coupons').select('*').eq('couple_id', coupleId),
        supabase.from('wheel_options').select('*').eq('couple_id', coupleId),
        supabase.from('vault_items').select('*').eq('owner_id', me.id),
        supabase.from('cycle_events').select('*').eq('owner_id', me.id),
        supabase.from('symptom_logs').select('*').eq('owner_id', me.id),
        supabase.from('events').select('*').eq('actor_id', me.id),
        supabase.from('weekly_reflections').select('*').eq('user_id', me.id),
        supabase.from('monthly_reviews').select('*').eq('user_id', me.id),
      ]);

      const firstError = [
        settingsRes.error,
        profilesRes.error,
        milestonesRes.error,
        sparksRes.error,
        answersRes.error,
        checkinsRes.error,
        manualsRes.error,
        envelopesRes.error,
        notesRes.error,
        couponsRes.error,
        wheelRes.error,
        drawerRes.error,
        cyclesRes.error,
        symptomsRes.error,
        eventsRes.error,
        reflectionsRes.error,
        reviewsRes.error,
      ].find(Boolean);

      if (firstError) {
        throw new Error(firstError.message);
      }

      const envelopes = (envelopesRes.data ?? []) as SealedEnvelope[];
      const unlockedIds = envelopes.filter((env) => env.is_unlocked).map((env) => env.id);
      let unlockedLetters: SealedLetterFull[] = [];

      if (unlockedIds.length > 0) {
        const lettersRes = await supabase
          .from('sealed_letters')
          .select('*')
          .eq('couple_id', coupleId)
          .in('id', unlockedIds);
        if (lettersRes.error) {
          throw new Error(lettersRes.error.message);
        }
        unlockedLetters = (lettersRes.data ?? []) as SealedLetterFull[];
      }

      const drawerRows = (drawerRes.data ?? []) as BackupVaultItem[];
      const decryptedForBackup = new Map<string, DecryptedVaultEntry>();
      const sessionKeys = activeKeySession.getKeys();
      if (sessionKeys) {
        for (const row of drawerRows) {
          if (!row.encrypted || !row.ciphertext || !row.nonce || !row.enc_version) continue;
          try {
            const pt = await decryptVaultItem(
              sessionKeys.vaultKey,
              { ciphertext: row.ciphertext, nonce: row.nonce, enc_version: row.enc_version },
              { itemId: row.id, ownerId: me.id }
            );
            decryptedForBackup.set(row.id, pt);
          } catch {
            // Skip decryption failure so backup still succeeds.
          }
        }
      }

      const payload = buildBackupPayload(
        {
          couple_settings: (settingsRes.data ?? []) as CoupleSettings[],
          profiles: (profilesRes.data ?? []) as Profile[],
          milestones: (milestonesRes.data ?? []) as MilestoneItem[],
          sparks: (sparksRes.data ?? []) as SparkEvent[],
          daily_answers: (answersRes.data ?? []) as DailyAnswer[],
          checkins: (checkinsRes.data ?? []) as CheckIn[],
          partner_manuals: (manualsRes.data ?? []) as PartnerManualSection[],
          letter_envelopes: envelopes,
          unlocked_letters: unlockedLetters,
          love_jar_notes: (notesRes.data ?? []) as LoveJarNote[],
          coupons: (couponsRes.data ?? []) as CouponItem[],
          wheel_options: (wheelRes.data ?? []) as WheelOption[],
          vault_items: drawerRows,
          cycle_events: (cyclesRes.data ?? []) as CycleEvent[],
          symptom_logs: (symptomsRes.data ?? []) as SymptomLog[],
          events: (eventsRes.data ?? []) as EventRow[],
          weekly_reflections: (reflectionsRes.data ?? []) as WeeklyReflectionRow[],
          monthly_reviews: (reviewsRes.data ?? []) as MonthlyReviewRow[],
        },
        {
          coupleId,
          coupleTimezone,
          meId: me.id,
          exportedAtIso: new Date().toISOString(),
          decryptedVaultItemsById: decryptedForBackup,
        }
      );

      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = getBackupFilename(todayIso);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setBackupSaved(true);
      window.setTimeout(() => setBackupSaved(false), 2500);
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Could not export backup.');
    } finally {
      setBackupExporting(false);
    }
  }

  const nowMs = useNowMs();
  const selectedTimezone = tzDraft ?? coupleTimezone;
  const timezoneOptions = getAvailableTimezones(selectedTimezone);

  const sortedMilestones = [...milestones].sort(
    (a, b) =>
      daysUntilNextOccurrence(a.milestone_date, a.recurring, todayIso) -
      daysUntilNextOccurrence(b.milestone_date, b.recurring, todayIso)
  );

  return (
    <div className="space-y-5 pb-8">
      <div>
        <h2 className="font-display text-3xl font-semibold text-fg">{t('us.title')}</h2>
        <p className="text-xs text-muted">{t('us.subtitle')}</p>
      </div>

      {/* Sub-tabs */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-page border border-line">
        <button
          type="button"
          onClick={() => setSubTab('days')}
          className={`min-h-[44px] py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === 'days' ? 'btn-primary' : 'text-muted hover:text-fg'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" /> {t('us.tab.dates')}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('particulars')}
          className={`min-h-[44px] py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === 'particulars' ? 'btn-primary' : 'text-muted hover:text-fg'
          }`}
        >
          <User className="w-3.5 h-3.5" /> {t('us.tab.particulars')}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('drawer')}
          className={`min-h-[44px] py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === 'drawer' ? 'btn-primary' : 'text-muted hover:text-fg'
          }`}
        >
          <Gift className="w-3.5 h-3.5" /> {t('us.tab.drawer')}
        </button>
      </div>

      {/* 1. SPECIAL DAYS & BIRTHDAYS */}
      {subTab === 'days' && (
        <div className="space-y-4">
          <form onSubmit={handleAddMilestone} className="surface-card rounded-2xl p-4 space-y-3">
            <p className="text-xs text-accent">
              Add a birthday, anniversary, or first
            </p>
            <input
              type="text"
              required
              value={mTitle}
              onChange={(e) => setMTitle(e.target.value)}
              placeholder="For example, birthday, first date, anniversary"
              className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3.5 py-2.5 text-base text-fg placeholder:text-muted focus:border-accent"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                required
                value={mDate}
                onChange={(e) => setMDate(e.target.value)}
                className="min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
              />
              <select
                value={mCategory}
                onChange={(e) => setMCategory(e.target.value)}
                className="min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
              >
                <option value="anniversary">Anniversary</option>
                <option value="birthday">Birthday</option>
                <option value="first">First</option>
                <option value="trip">Trip or date</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-xs text-muted min-h-[44px] cursor-pointer">
              <input
                type="checkbox"
                checked={mRecurring}
                onChange={(e) => setMRecurring(e.target.checked)}
                className="accent-accent w-4 h-4"
              />
              Repeats every year
            </label>
            <button
              type="submit"
              className="w-full min-h-[44px] btn-primary rounded-xl py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add date
            </button>
          </form>

          <div className="space-y-2.5">
            {sortedMilestones.length === 0 ? (
              <div className="surface-card rounded-2xl p-6 text-center text-xs text-muted">
                Add both of your birthdays, your anniversary, and other dates worth keeping.
              </div>
            ) : (
              sortedMilestones.map((m) => {
                const daysLeft = daysUntilNextOccurrence(m.milestone_date, m.recurring, todayIso);
                const nextIso = getNextOccurrenceIso(m.milestone_date, m.recurring, todayIso);
                const cd = nextIso ? countdownTo(nextIso, nowMs, coupleTimezone) : null;
                return (
                  <div
                    key={m.id}
                    className="surface-card rounded-2xl p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <span className="text-xs text-accent">
                        {m.category}
                      </span>
                      <p className="font-display text-xl text-fg font-semibold">{m.title}</p>
                      <p className="text-xs text-muted tabular-nums">{m.milestone_date}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        role="timer"
                        aria-live="off"
                        className="px-2.5 py-1 rounded-full bg-raised border border-line text-[11px] font-semibold text-accent tabular-nums"
                      >
                        {daysLeft === 0
                          ? 'Today'
                          : daysLeft > 0 && cd && !cd.reached
                          ? `${cd.days}d ${padTwo(cd.hours)}h ${padTwo(cd.minutes)}m ${padTwo(cd.seconds)}s`
                          : daysLeft > 0
                          ? `In ${daysLeft}d`
                          : `${Math.abs(daysLeft)}d ago`}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteMilestone(m.id)}
                        aria-label={`Delete ${m.title}`}
                        className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-muted hover:text-fg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* 2. PARTICULARS */}
      {subTab === 'particulars' && (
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
                  onChange={(e) => setBirthdayDraft(e.target.value)}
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
                      setKnowDraft((prev) => ({ ...prev, [f.key]: e.target.value }))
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
      )}

      {/* 3. PRIVATE DRAWER (OWNER ONLY) */}
      {subTab === 'drawer' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-raised border border-line p-3.5 flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-accent shrink-0 mt-0.5" />
            <p className="text-xs text-fg">
              <strong>Hidden from {partner?.display_name || 'your partner'}:</strong>{' '}
              Protected at the database level so you can keep gift ideas and plans private.
            </p>
          </div>

          <form onSubmit={handleAddDrawerItem} className="surface-card rounded-2xl p-4 space-y-2.5">
            <input
              type="text"
              required
              value={vTitle}
              onChange={(e) => setVTitle(e.target.value)}
              placeholder="Gift idea your partner mentioned"
              className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3.5 py-2.5 text-base text-fg placeholder:text-muted focus:border-accent"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={vOccasion}
                onChange={(e) => setVOccasion(e.target.value)}
                placeholder="Occasion (birthday)"
                className="min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
              />
              <input
                type="text"
                value={vBudget}
                onChange={(e) => setVBudget(e.target.value)}
                placeholder="Budget (for example, 3500 BDT)"
                className="min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
              />
            </div>
            <input
              type="text"
              value={vNotes}
              onChange={(e) => setVNotes(e.target.value)}
              placeholder="Link, shade, or note"
              className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] btn-primary rounded-xl py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Save to Private Drawer
            </button>
          </form>

          <div className="space-y-2">
            {drawerItems.length === 0 ? (
              <div className="surface-card rounded-2xl p-6 text-center text-xs text-muted">
                {t('us.drawerEmpty')}
              </div>
            ) : (
              drawerItems.map((item) => {
                const dec = item.encrypted ? decryptedDrawer.get(item.id) : null;
                const isLockedEncrypted = Boolean(item.encrypted && !dec);
                const displayTitle = isLockedEncrypted
                  ? 'Encrypted item'
                  : (dec?.title ?? item.title ?? 'Untitled');
                const displayOccasion = isLockedEncrypted ? null : (dec?.occasion ?? item.occasion);
                const displayBudget = isLockedEncrypted ? null : (dec?.budget ?? item.budget);
                const displayNotes = isLockedEncrypted
                  ? 'Unlock your encryption keys below to read this item.'
                  : (dec?.notes ?? item.notes);

                return (
                  <div
                    key={item.id}
                    className={`surface-card rounded-2xl p-3.5 flex items-start justify-between gap-3 ${
                      item.purchased ? 'opacity-65' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void handleTogglePurchased(item)}
                      aria-label={item.purchased ? 'Mark unpurchased' : 'Mark purchased'}
                      className="min-w-[44px] min-h-[44px] -my-2 -ml-2 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center ${
                          item.purchased
                            ? 'bg-accent border-accent text-on-accent'
                            : 'bg-page border-line'
                        }`}
                      >
                        {item.purchased && <Check className="w-3.5 h-3.5" />}
                      </span>
                    </button>
                    <div className="flex-1 min-w-0">
                      <p
                        className={`text-sm font-medium ${
                          item.purchased ? 'line-through text-muted' : 'text-fg'
                        }`}
                      >
                        {displayTitle}
                      </p>
                      {(displayOccasion || displayBudget) && (
                        <p className="text-xs text-accent">
                          {[displayOccasion, displayBudget].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      {displayNotes && (
                        <p className="text-xs text-muted mt-0.5 break-words">
                          {displayNotes}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteDrawerItem(item.id)}
                      aria-label={`Delete ${displayTitle}`}
                      className="min-w-[44px] min-h-[44px] -my-2 -mr-2 flex items-center justify-center text-muted hover:text-fg cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* End-to-end encryption keys, safety number, recovery drill, and migration */}
      <SecurityPanel
        coupleId={coupleId}
        userId={me.id}
        partnerId={partner?.id ?? null}
        partnerName={partner?.display_name || 'your partner'}
        onSessionChanged={() => {
          void decryptDrawerRows(drawerItems);
        }}
        onMigrationComplete={loadUsData}
      />

      {/* Couple Timezone */}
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

      {/* Language and digits (per-person on public.profiles) */}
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

      {/* Theme Studio (Stage 2.8.1) */}
      <ThemeStudio me={me} onProfileUpdated={onProfileUpdated} />

      {/* Public Model Cache Manager (Stage 2.8.2) */}
      <ModelCacheCard />

      {/* Web Push Notifications (Stage 2.8.3) */}
      <NotificationsCard userId={me.id} />

      {/* Insights */}
      <section className="surface-card rounded-2xl p-4 space-y-2.5">
        <p className="text-xs text-accent">{t('us.insightsTitle')}</p>
        <p className="text-xs text-muted">{t('us.insightsBody')}</p>
        <button
          type="button"
          onClick={onOpenInsights}
          className="w-full min-h-[44px] btn-secondary rounded-xl py-2.5 text-xs font-semibold cursor-pointer"
        >
          {t('us.openInsights')}
        </button>
      </section>

      {/* Understanding Library */}
      <section className="surface-card rounded-2xl p-4 space-y-2.5">
        <p className="text-xs text-accent">{t('us.libraryTitle')}</p>
        <p className="text-xs text-muted">{t('us.libraryBody')}</p>
        <button
          type="button"
          onClick={onOpenLibrary}
          className="w-full min-h-[44px] btn-secondary rounded-xl py-2.5 text-xs font-semibold cursor-pointer"
        >
          {t('us.openLibrary')}
        </button>
      </section>

      {/* One-click JSON backup */}
      <section className="surface-card rounded-2xl p-4 space-y-2.5">
        <p className="text-xs text-accent flex items-center gap-1.5">
          <Download className="w-3.5 h-3.5" /> {t('us.backupTitle')}
        </p>
        <p className="text-xs text-muted">{t('us.backupBody')}</p>
        <button
          type="button"
          disabled={backupExporting}
          onClick={() => void handleExportBackup()}
          className="w-full min-h-[44px] btn-secondary rounded-xl py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {backupSaved ? (
            <>
              <Check className="w-3.5 h-3.5 text-accent" /> {t('us.backupDone')}
            </>
          ) : backupExporting ? (
            t('us.backupPreparing')
          ) : (
            <>
              <Download className="w-3.5 h-3.5 text-accent" /> {t('us.backupButton')}
            </>
          )}
        </button>
        {backupError && (
          <p
            role="alert"
            className="text-xs text-fg bg-accent-alt border border-line rounded-xl px-3 py-2"
          >
            {backupError}
          </p>
        )}
      </section>

      {/* Space Management */}
      <div className="pt-4 border-t border-line flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            if (window.confirm(t('us.leaveConfirm'))) {
              onLeaveSpace();
            }
          }}
          className="min-h-[44px] text-xs text-muted hover:text-fg flex items-center gap-1.5 cursor-pointer"
        >
          <Shield className="w-3.5 h-3.5" /> {t('us.leaveSpace')}
        </button>

        <button
          type="button"
          onClick={onSignOut}
          className="min-h-[44px] text-xs text-muted hover:text-fg flex items-center gap-1.5 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" /> {t('common.signOut')}
        </button>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { Check, Download } from 'lucide-react';
import { useI18n } from '../../i18n';
import { supabase } from '../../lib/supabase';
import {
  buildBackupPayload,
  getBackupFilename,
  type BackupVaultItem,
  type DecryptedVaultEntry,
} from '../../lib/backup';
import { activeKeySession, decryptVaultItem } from '../../lib/crypto';
import type {
  CheckIn,
  CoupleSettings,
  CouponItem,
  CycleEvent,
  DailyAnswer,
  EventRow,
  LoveJarNote,
  MilestoneItem,
  MonthlyReviewRow,
  PartnerManualSection,
  Profile,
  SealedEnvelope,
  SealedLetterFull,
  SparkEvent,
  SymptomLog,
  WeeklyReflectionRow,
  WheelOption,
} from '../../types';

interface BackupExportCardProps {
  coupleId: string;
  coupleTimezone: string;
  todayIso: string;
  meId: string;
}

export function BackupExportCard({
  coupleId,
  coupleTimezone,
  todayIso,
  meId,
}: BackupExportCardProps) {
  const { t } = useI18n();
  const [backupExporting, setBackupExporting] = useState(false);
  const [backupSaved, setBackupSaved] = useState(false);
  const [backupError, setBackupError] = useState<string | null>(null);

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
        supabase.from('vault_items').select('*').eq('owner_id', meId),
        supabase.from('cycle_events').select('*').eq('owner_id', meId),
        supabase.from('symptom_logs').select('*').eq('owner_id', meId),
        supabase.from('events').select('*').eq('actor_id', meId),
        supabase.from('weekly_reflections').select('*').eq('user_id', meId),
        supabase.from('monthly_reviews').select('*').eq('user_id', meId),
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
              { itemId: row.id, ownerId: meId }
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
          meId,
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

  return (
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
  );
}

import type {
  CheckIn,
  CoupleSettings,
  CouponItem,
  CycleEvent,
  DailyAnswer,
  EventRow,
  LoveJarNote,
  MilestoneItem,
  PartnerManualSection,
  Profile,
  SealedEnvelope,
  SealedLetterFull,
  SparkEvent,
  SymptomLog,
  VaultItem,
  WheelOption,
  MonthlyReviewRow,
  WeeklyReflectionRow,
} from '../types';

/**
 * Backup export format version history:
 * - v1: couple shared data, own Private Drawer, own cycle/symptom logs, unlocked letters,
 *   and envelope metadata only for locked letters.
 * - v2: adds tables.events containing only the signed-in user's own non-repair events
 *   (actor_id === exported_for_user_id). Repair events are never exported.
 * - v3: adds tables.weekly_reflections and tables.monthly_reviews containing strictly
 *   the signed-in user's own records (user_id === exported_for_user_id). Repair records
 *   are never exported.
 */
export const BACKUP_FORMAT_VERSION = 3;

export interface BackupLetterEntry {
  id: string;
  sender_id: string;
  unlock_date: string;
  is_unlocked: boolean;
  title?: string;
  body?: string;
  created_at?: string;
}

export interface BackupVaultItem extends Omit<VaultItem, 'title'> {
  title: string | null;
  encrypted?: boolean;
  ciphertext?: string | null;
  nonce?: string | null;
  enc_version?: number | null;
}

export interface BackupRawData {
  couple_settings: CoupleSettings[];
  profiles: Profile[];
  milestones: MilestoneItem[];
  sparks: SparkEvent[];
  daily_answers: DailyAnswer[];
  checkins: CheckIn[];
  partner_manuals: PartnerManualSection[];
  letter_envelopes: SealedEnvelope[];
  unlocked_letters: SealedLetterFull[];
  love_jar_notes: LoveJarNote[];
  coupons: CouponItem[];
  wheel_options: WheelOption[];
  vault_items: BackupVaultItem[];
  cycle_events: CycleEvent[];
  symptom_logs: SymptomLog[];
  events: EventRow[];
  weekly_reflections: WeeklyReflectionRow[];
  monthly_reviews: MonthlyReviewRow[];
}

export interface BackupPayload {
  format_version: number;
  exported_at: string;
  couple_id: string;
  couple_timezone: string;
  exported_for_user_id: string;
  tables: {
    couple_settings: CoupleSettings[];
    profiles: Profile[];
    milestones: MilestoneItem[];
    sparks: SparkEvent[];
    daily_answers: DailyAnswer[];
    checkins: CheckIn[];
    partner_manuals: PartnerManualSection[];
    sealed_letters: BackupLetterEntry[];
    love_jar_notes: LoveJarNote[];
    coupons: CouponItem[];
    wheel_options: WheelOption[];
    vault_items: BackupVaultItem[];
    cycle_events: CycleEvent[];
    symptom_logs: SymptomLog[];
    events: EventRow[];
    weekly_reflections: WeeklyReflectionRow[];
    monthly_reviews: MonthlyReviewRow[];
  };
}

export interface DecryptedVaultEntry {
  title: string;
  link: string | null;
  budget: string | null;
  occasion: string | null;
  notes: string | null;
}

export interface BuildBackupOptions {
  coupleId: string;
  coupleTimezone: string;
  meId: string;
  exportedAtIso: string;
  decryptedVaultItemsById?: ReadonlyMap<string, DecryptedVaultEntry>;
}

export function getBackupFilename(dateIso: string): string {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? dateIso : 'export';
  return `aeorbound-backup-${safeDate}.json`;
}

/**
 * Builds a client-side JSON backup payload strictly scoped to what the signed-in
 * user may keep: couple shared data, their own Private Drawer items (decrypted in
 * memory only while unlocked; locked encrypted items preserve metadata/ciphertext
 * without failing), their own cycle/symptom logs, their own non-repair events (v2),
 * and envelope-only metadata for locked letters. Never includes partner Private Drawer
 * items, partner cycle/symptom logs, partner events, Repair data, locked letter
 * body/title text, invites, keys, tokens, or legacy tables.
 */
export function buildBackupPayload(
  raw: BackupRawData,
  options: BuildBackupOptions
): BackupPayload {
  const unlockedById = new Map(raw.unlocked_letters.map((letter) => [letter.id, letter]));

  const sealedLetters: BackupLetterEntry[] = raw.letter_envelopes.map((env) => {
    if (!env.is_unlocked) {
      return {
        id: env.id,
        sender_id: env.sender_id,
        unlock_date: env.unlock_date,
        is_unlocked: false,
      };
    }

    const full = unlockedById.get(env.id);
    if (!full) {
      return {
        id: env.id,
        sender_id: env.sender_id,
        unlock_date: env.unlock_date,
        is_unlocked: true,
      };
    }

    return {
      id: full.id,
      sender_id: full.sender_id,
      unlock_date: full.unlock_date,
      is_unlocked: true,
      title: full.title,
      body: full.body,
      created_at: full.created_at,
    };
  });

  const ownVaultItems: BackupVaultItem[] = raw.vault_items
    .filter((item) => item.owner_id === options.meId)
    .map((item) => {
      if (!item.encrypted) {
        return item;
      }
      const decrypted = options.decryptedVaultItemsById?.get(item.id);
      if (!decrypted) {
        // Locked: never fail backup and never invent plaintext.
        return {
          id: item.id,
          owner_id: item.owner_id,
          title: null,
          link: null,
          budget: null,
          occasion: null,
          notes: null,
          purchased: item.purchased,
          created_at: item.created_at,
          encrypted: true,
          ciphertext: item.ciphertext ?? null,
          nonce: item.nonce ?? null,
          enc_version: item.enc_version ?? null,
        };
      }
      return {
        id: item.id,
        owner_id: item.owner_id,
        title: decrypted.title,
        link: decrypted.link,
        budget: decrypted.budget,
        occasion: decrypted.occasion,
        notes: decrypted.notes,
        purchased: item.purchased,
        created_at: item.created_at,
        encrypted: true,
      };
    });

  return {
    format_version: BACKUP_FORMAT_VERSION,
    exported_at: options.exportedAtIso,
    couple_id: options.coupleId,
    couple_timezone: options.coupleTimezone,
    exported_for_user_id: options.meId,
    tables: {
      couple_settings: raw.couple_settings,
      profiles: raw.profiles,
      milestones: raw.milestones,
      sparks: raw.sparks,
      daily_answers: raw.daily_answers,
      checkins: raw.checkins,
      partner_manuals: raw.partner_manuals,
      sealed_letters: sealedLetters,
      love_jar_notes: raw.love_jar_notes,
      coupons: raw.coupons,
      wheel_options: raw.wheel_options,
      vault_items: ownVaultItems,
      cycle_events: raw.cycle_events.filter((item) => item.owner_id === options.meId),
      symptom_logs: raw.symptom_logs.filter((item) => item.owner_id === options.meId),
      events: raw.events.filter(
        (item) =>
          item.actor_id === options.meId &&
          !item.event_type.toLowerCase().includes('repair')
      ),
      weekly_reflections: raw.weekly_reflections.filter(
        (item) => item.user_id === options.meId
      ),
      monthly_reviews: raw.monthly_reviews.filter(
        (item) => item.user_id === options.meId
      ),
    },
  };
}

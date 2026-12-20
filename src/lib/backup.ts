import type {
  CheckIn,
  CoupleSettings,
  CouponItem,
  CycleEvent,
  DailyAnswer,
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
} from '../types';

export const BACKUP_FORMAT_VERSION = 1;

export interface BackupLetterEntry {
  id: string;
  sender_id: string;
  unlock_date: string;
  is_unlocked: boolean;
  title?: string;
  body?: string;
  created_at?: string;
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
  vault_items: VaultItem[];
  cycle_events: CycleEvent[];
  symptom_logs: SymptomLog[];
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
    vault_items: VaultItem[];
    cycle_events: CycleEvent[];
    symptom_logs: SymptomLog[];
  };
}

export interface BuildBackupOptions {
  coupleId: string;
  coupleTimezone: string;
  meId: string;
  exportedAtIso: string;
}

export function getBackupFilename(dateIso: string): string {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? dateIso : 'export';
  return `aeorbound-backup-${safeDate}.json`;
}

/**
 * Builds a client-side JSON backup payload strictly scoped to what the signed-in
 * user may keep: couple shared data, their own Private Drawer items, their own
 * cycle/symptom logs, and envelope-only metadata for locked letters.
 * Never includes partner Private Drawer items, partner cycle/symptom logs,
 * locked letter body/title text, invites, keys, tokens, or legacy tables.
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
      vault_items: raw.vault_items.filter((item) => item.owner_id === options.meId),
      cycle_events: raw.cycle_events.filter((item) => item.owner_id === options.meId),
      symptom_logs: raw.symptom_logs.filter((item) => item.owner_id === options.meId),
    },
  };
}

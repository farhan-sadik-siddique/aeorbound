import { useEffect, useState } from 'react';
import { Calendar, Gift, User } from 'lucide-react';
import { useI18n } from '../../i18n';
import { supabase } from '../../lib/supabase';
import type { BackupVaultItem, DecryptedVaultEntry } from '../../lib/backup';
import { activeKeySession, decryptVaultItem } from '../../lib/crypto';
import type { UpdateTimezoneResult } from '../couple/useCoupleTimezone';
import type { MilestoneItem, Profile } from '../../types';
import { AccountActionsFooter } from './AccountActionsFooter';
import { BackupExportCard } from './BackupExportCard';
import { CoupleTimezoneCard } from './CoupleTimezoneCard';
import { LanguagePrefsCard } from './LanguagePrefsCard';
import { ModelCacheCard } from './ModelCacheCard';
import { NotificationsCard } from './NotificationsCard';
import { ParticularsSection } from './ParticularsSection';
import { PrivateDrawerSection } from './PrivateDrawerSection';
import { SecurityPanel } from './SecurityPanel';
import { SpecialDaysSection } from './SpecialDaysSection';
import { ThemeStudio } from './ThemeStudio';

interface UsTabProps {
  coupleId: string;
  coupleTimezone: string;
  todayIso: string;
  onUpdateTimezone: (timezone: string) => Promise<UpdateTimezoneResult>;
  me: Profile;
  partner: Profile | null;
  onProfileUpdated: (p: Profile) => void;
  onOpenCare: () => void;
  onOpenSearch: () => void;
  onOpenInsights: () => void;
  onOpenLibrary: () => void;
  onLeaveSpace: () => void;
  onSignOut: () => void;
}

export function UsTab({
  coupleId,
  coupleTimezone,
  todayIso,
  onUpdateTimezone,
  me,
  partner,
  onProfileUpdated,
  onOpenCare,
  onOpenSearch,
  onOpenInsights,
  onOpenLibrary,
  onLeaveSpace,
  onSignOut,
}: UsTabProps) {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<'days' | 'particulars' | 'drawer'>('days');

  // Milestones
  const [milestones, setMilestones] = useState<MilestoneItem[]>([]);

  // Private Drawer (owner-only in RLS; optionally E2EE when keys are unlocked)
  const [drawerItems, setDrawerItems] = useState<BackupVaultItem[]>([]);
  const [decryptedDrawer, setDecryptedDrawer] = useState<Map<string, DecryptedVaultEntry>>(
    () => new Map()
  );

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

      {subTab === 'days' && (
        <SpecialDaysSection
          coupleId={coupleId}
          coupleTimezone={coupleTimezone}
          todayIso={todayIso}
          userId={me.id}
          milestones={milestones}
          onMilestonesChange={setMilestones}
        />
      )}

      {subTab === 'particulars' && (
        <ParticularsSection
          me={me}
          partner={partner}
          onProfileUpdated={onProfileUpdated}
        />
      )}

      {subTab === 'drawer' && (
        <PrivateDrawerSection
          ownerId={me.id}
          partnerName={partner?.display_name ?? null}
          drawerItems={drawerItems}
          decryptedDrawer={decryptedDrawer}
          onDrawerItemsChange={setDrawerItems}
          onDecryptedDrawerChange={setDecryptedDrawer}
        />
      )}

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

      <CoupleTimezoneCard
        coupleTimezone={coupleTimezone}
        todayIso={todayIso}
        onUpdateTimezone={onUpdateTimezone}
      />

      <LanguagePrefsCard me={me} onProfileUpdated={onProfileUpdated} />

      <ThemeStudio me={me} onProfileUpdated={onProfileUpdated} />

      <ModelCacheCard />

      <NotificationsCard userId={me.id} />

      <section className="surface-card rounded-2xl p-4 space-y-2">
        <p className="text-xs text-accent">{t('us.moreTitle')}</p>
        <div className="divide-y divide-line rounded-xl border border-line overflow-hidden bg-page">
          <div className="p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-fg break-words">{t('us.careTitle')}</p>
              <p className="text-xs text-muted break-words">{t('us.careBody')}</p>
            </div>
            <button
              type="button"
              onClick={onOpenCare}
              className="min-h-[44px] btn-secondary rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer shrink-0"
            >
              {t('us.openCare')}
            </button>
          </div>
          <div className="p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-fg break-words">{t('us.searchTitle')}</p>
              <p className="text-xs text-muted break-words">{t('us.searchBody')}</p>
            </div>
            <button
              type="button"
              onClick={onOpenSearch}
              className="min-h-[44px] btn-secondary rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer shrink-0"
            >
              {t('us.openSearch')}
            </button>
          </div>
          <div className="p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-fg break-words">{t('us.insightsTitle')}</p>
              <p className="text-xs text-muted break-words">{t('us.insightsBody')}</p>
            </div>
            <button
              type="button"
              onClick={onOpenInsights}
              className="min-h-[44px] btn-secondary rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer shrink-0"
            >
              {t('us.openInsights')}
            </button>
          </div>
          <div className="p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-fg break-words">{t('us.libraryTitle')}</p>
              <p className="text-xs text-muted break-words">{t('us.libraryBody')}</p>
            </div>
            <button
              type="button"
              onClick={onOpenLibrary}
              className="min-h-[44px] btn-secondary rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer shrink-0"
            >
              {t('us.openLibrary')}
            </button>
          </div>
        </div>
      </section>

      <BackupExportCard
        coupleId={coupleId}
        coupleTimezone={coupleTimezone}
        todayIso={todayIso}
        meId={me.id}
      />

      <AccountActionsFooter onLeaveSpace={onLeaveSpace} onSignOut={onSignOut} />
    </div>
  );
}

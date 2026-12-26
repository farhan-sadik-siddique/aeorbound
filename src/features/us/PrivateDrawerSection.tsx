import { useState } from 'react';
import { Check, Lock, Plus, Trash2 } from 'lucide-react';
import { useI18n } from '../../i18n';
import { supabase } from '../../lib/supabase';
import type { BackupVaultItem, DecryptedVaultEntry } from '../../lib/backup';
import { activeKeySession, encryptVaultItem } from '../../lib/crypto';

interface PrivateDrawerSectionProps {
  ownerId: string;
  partnerName: string | null;
  drawerItems: BackupVaultItem[];
  decryptedDrawer: Map<string, DecryptedVaultEntry>;
  onDrawerItemsChange: (next: BackupVaultItem[]) => void;
  onDecryptedDrawerChange: (
    updater: (prev: Map<string, DecryptedVaultEntry>) => Map<string, DecryptedVaultEntry>
  ) => void;
}

export function PrivateDrawerSection({
  ownerId,
  partnerName,
  drawerItems,
  decryptedDrawer,
  onDrawerItemsChange,
  onDecryptedDrawerChange,
}: PrivateDrawerSectionProps) {
  const { t } = useI18n();
  const [vTitle, setVTitle] = useState('');
  const [vBudget, setVBudget] = useState('');
  const [vOccasion, setVOccasion] = useState('');
  const [vNotes, setVNotes] = useState('');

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
            ownerId,
          });
          return supabase
            .from('vault_items')
            .insert({
              id,
              owner_id: ownerId,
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
            owner_id: ownerId,
            title: plaintext.title,
            budget: plaintext.budget,
            occasion: plaintext.occasion,
            notes: plaintext.notes,
          })
          .select()
          .single();

    if (!res.error && res.data) {
      const inserted = res.data as BackupVaultItem;
      onDrawerItemsChange([inserted, ...drawerItems]);
      if (inserted.encrypted) {
        onDecryptedDrawerChange((prev) => {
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
      onDrawerItemsChange(
        drawerItems.map((v) => (v.id === item.id ? (data as BackupVaultItem) : v))
      );
    }
  }

  async function handleDeleteDrawerItem(id: string) {
    await supabase.from('vault_items').delete().eq('id', id);
    onDrawerItemsChange(drawerItems.filter((v) => v.id !== id));
    onDecryptedDrawerChange((prev) => {
      const next = new Map(prev);
      next.delete(id);
      return next;
    });
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-raised border border-line p-3.5 flex items-start gap-2.5">
        <Lock className="w-4 h-4 text-accent shrink-0 mt-0.5" />
        <p className="text-xs text-fg">
          <strong>Hidden from {partnerName || 'your partner'}:</strong>{' '}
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
  );
}

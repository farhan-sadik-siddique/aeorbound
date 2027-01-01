import { Command } from 'cmdk';
import {
  Compass,
  Gamepad2,
  Home,
  Mail,
  MessageCircle,
  Search,
  Zap,
  Users,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n';
import {
  COMMAND_PALETTE_ITEMS,
  PALETTE_GROUP_ORDER,
  type CommandPaletteItemDef,
  type PaletteDestination,
} from './commandPaletteItems';
import './shellOverlays.css';

export interface SearchPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (destination: PaletteDestination) => void;
}

function itemIcon(item: CommandPaletteItemDef) {
  switch (item.destination.kind) {
    case 'tab':
      if (item.destination.tab === 'home') return Home;
      if (item.destination.tab === 'chat') return MessageCircle;
      if (item.destination.tab === 'play') return Compass;
      if (item.destination.tab === 'story') return Mail;
      return Users;
    case 'screen':
      if (item.destination.screen === 'games') return Gamepad2;
      if (item.destination.screen === 'search') return Search;
      return Users;
    case 'story_subtab':
      return Mail;
    case 'quick_action':
      return Zap;
  }
}

/**
 * Lazy-loaded top-bar navigation palette built with `cmdk`.
 * Static navigation index only: never queries user data or private records.
 */
export function SearchPalette({ open, onOpenChange, onNavigate }: SearchPaletteProps) {
  const { t } = useI18n();

  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label={t('palette.dialogLabel')}
      overlayClassName="cmdk-overlay"
      contentClassName="cmdk-dialog"
    >
      <div className="flex items-center gap-2 border-b border-line px-3">
        <Search className="w-4 h-4 text-muted shrink-0" aria-hidden="true" />
        <Command.Input placeholder={t('palette.placeholder')} />
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          aria-label={t('common.close')}
          className="min-w-[44px] min-h-[44px] -mr-1 rounded-xl text-muted hover:text-fg flex items-center justify-center cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <Command.List>
        <Command.Empty>{t('palette.empty')}</Command.Empty>
        {PALETTE_GROUP_ORDER.map((group) => {
          const groupItems = COMMAND_PALETTE_ITEMS.filter((i) => i.group === group.id);
          return (
            <Command.Group key={group.id} heading={t(group.labelKey)}>
              {groupItems.map((item) => {
                const Icon = itemIcon(item);
                const label = t(item.labelKey);
                return (
                  <Command.Item
                    key={item.id}
                    value={`${label} ${item.keywords.join(' ')}`}
                    onSelect={() => {
                      onOpenChange(false);
                      onNavigate(item.destination);
                    }}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
                      <span className="truncate">{label}</span>
                    </span>
                  </Command.Item>
                );
              })}
            </Command.Group>
          );
        })}
      </Command.List>
    </Command.Dialog>
  );
}

export default SearchPalette;

import { LogOut, Shield } from 'lucide-react';
import { useI18n } from '../../i18n';

interface AccountActionsFooterProps {
  onLeaveSpace: () => void;
  onSignOut: () => void;
}

export function AccountActionsFooter({
  onLeaveSpace,
  onSignOut,
}: AccountActionsFooterProps) {
  const { t } = useI18n();

  return (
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
  );
}

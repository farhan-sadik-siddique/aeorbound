import { CSPProvider } from '@base-ui/react/csp-provider';
import { Drawer } from '@base-ui/react/drawer';
import {
  Activity,
  Camera,
  Gamepad2,
  Moon,
  Phone,
  Tv,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { triggerHaptic } from '../lib/device/haptics';
import './shellOverlays.css';

export type QuickActionId =
  | 'check_in'
  | 'add_memory'
  | 'goodnight'
  | 'start_call'
  | 'start_game'
  | 'watch_together';

export interface QuickActionsDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectAction: (action: QuickActionId) => void;
}

const SNAP_POINTS: Drawer.Root.SnapPoint[] = [0.68, 0.88];

/**
 * Lazy-loaded Quick-Action bottom sheet built with Base UI Drawer only.
 * Styled strictly with Nocturne CSS variables and supports swipe-to-dismiss + snap points.
 */
export function QuickActionsDrawer({
  open,
  onOpenChange,
  onSelectAction,
}: QuickActionsDrawerProps) {
  const { t } = useI18n();

  const actions: Array<{
    id: QuickActionId;
    label: string;
    desc: string;
    icon: typeof Activity;
  }> = [
    {
      id: 'check_in',
      label: t('quickActions.checkIn'),
      desc: t('quickActions.checkInDesc'),
      icon: Activity,
    },
    {
      id: 'add_memory',
      label: t('quickActions.addMemory'),
      desc: t('quickActions.addMemoryDesc'),
      icon: Camera,
    },
    {
      id: 'goodnight',
      label: t('quickActions.goodnight'),
      desc: t('quickActions.goodnightDesc'),
      icon: Moon,
    },
    {
      id: 'start_call',
      label: t('quickActions.startCall'),
      desc: t('quickActions.startCallDesc'),
      icon: Phone,
    },
    {
      id: 'start_game',
      label: t('quickActions.startGame'),
      desc: t('quickActions.startGameDesc'),
      icon: Gamepad2,
    },
    {
      id: 'watch_together',
      label: t('quickActions.watchTogether'),
      desc: t('quickActions.watchTogetherDesc'),
      icon: Tv,
    },
  ];

  function handlePick(id: QuickActionId) {
    triggerHaptic('light');
    onOpenChange(false);
    onSelectAction(id);
  }

  return (
    <CSPProvider disableStyleElements>
      <Drawer.Root
        open={open}
        onOpenChange={(nextOpen) => onOpenChange(nextOpen)}
        swipeDirection="down"
        snapPoints={SNAP_POINTS}
      >
        <Drawer.VirtualKeyboardProvider>
          <Drawer.SwipeArea className="qa-drawer-swipe-area" aria-hidden="true" />
          <Drawer.Portal>
            <Drawer.Backdrop className="qa-drawer-backdrop" />
            <Drawer.Viewport className="qa-drawer-viewport">
              <Drawer.Popup className="qa-drawer-popup">
                <div className="qa-drawer-handle" aria-hidden="true" />
                <Drawer.Content className="px-4 pb-5 pt-2 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Drawer.Title className="font-display text-2xl font-semibold text-fg break-words">
                        {t('quickActions.title')}
                      </Drawer.Title>
                      <Drawer.Description className="text-xs text-muted mt-0.5 break-words">
                        {t('quickActions.description')}
                      </Drawer.Description>
                    </div>
                    <Drawer.Close
                      aria-label={t('common.close')}
                      className="min-w-[44px] min-h-[44px] rounded-xl bg-raised border border-line text-muted hover:text-fg flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </Drawer.Close>
                  </div>

                  <div className="divide-y divide-line border border-line rounded-2xl overflow-hidden bg-page">
                    {actions.map((action) => {
                      const Icon = action.icon;
                      return (
                        <button
                          key={action.id}
                          type="button"
                          onClick={() => handlePick(action.id)}
                          className="w-full min-h-[52px] px-3.5 py-3 flex items-center gap-3 text-left hover:bg-raised focus-visible:bg-raised transition cursor-pointer tactile-press"
                        >
                          <span className="w-9 h-9 rounded-xl bg-raised border border-line flex items-center justify-center text-accent shrink-0">
                            <Icon className="w-4 h-4" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-medium text-fg break-words">
                              {action.label}
                            </span>
                            <span className="block text-xs text-muted break-words">
                              {action.desc}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </Drawer.Content>
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.VirtualKeyboardProvider>
      </Drawer.Root>
    </CSPProvider>
  );
}

export default QuickActionsDrawer;

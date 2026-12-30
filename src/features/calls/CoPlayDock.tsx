import {
  Maximize2,
  Mic,
  MicOff,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useI18n } from '../../i18n';

export interface CoPlayDockProps {
  partnerName: string;
  statusText: string;
  muted: boolean;
  cameraOff: boolean;
  isVideo: boolean;
  screenSharing: boolean;
  screenAudioActive?: boolean;
  screenAudioMuted?: boolean;
  partnerSharingScreen?: boolean;
  canShareScreen: boolean;
  reconnecting?: boolean;
  previewBadge?: string;
  onToggleMute: () => void;
  onToggleCamera?: () => void;
  onToggleScreenShare: () => void;
  onToggleScreenAudioMute?: () => void;
  onExpand: () => void;
  onHangUp: () => void;
}

/**
 * Compact floating/docked Co-Play bar (PiP) that stays above the bottom tab
 * bar and clear of all 11 game boards while switching between tabs.
 */
export function CoPlayDock({
  partnerName,
  statusText,
  muted,
  cameraOff,
  isVideo,
  screenSharing,
  screenAudioActive = false,
  screenAudioMuted = false,
  partnerSharingScreen = false,
  canShareScreen,
  reconnecting = false,
  previewBadge,
  onToggleMute,
  onToggleCamera,
  onToggleScreenShare,
  onToggleScreenAudioMute,
  onExpand,
  onHangUp,
}: CoPlayDockProps) {
  const { t } = useI18n();

  return (
    <div
      role="region"
      aria-label={t('calls.dockAria', { partner: partnerName })}
      className="fixed left-3 right-3 z-40 mx-auto max-w-lg surface-card border border-accent rounded-2xl px-3 py-2 flex items-center justify-between gap-2 shadow-lg"
      style={{ bottom: 'calc(5rem + var(--vv-keyboard-inset, 0px))' }}
    >
      <button
        type="button"
        onClick={onExpand}
        aria-label={t('calls.expand')}
        className="min-w-0 flex-1 flex items-center gap-2.5 text-left cursor-pointer min-h-[44px]"
      >
        <span
          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
            reconnecting ? 'bg-accent-alt' : 'bg-accent'
          }`}
          aria-hidden="true"
        />
        <span className="min-w-0">
          <span className="block text-xs font-semibold text-fg truncate">
            {partnerName}
          </span>
          <span className="block text-[11px] text-muted truncate tabular-nums">
            {previewBadge ? `${previewBadge} · ` : ''}
            {statusText}
            {screenSharing
              ? screenAudioActive
                ? ` · ${t('calls.screenAudioLive')}`
                : ` · ${t('calls.sharingBadge')}`
              : partnerSharingScreen
                ? ` · ${t('calls.partnerSharingBadge', { partner: partnerName })}`
                : ''}
          </span>
        </span>
      </button>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? t('calls.unmute') : t('calls.mute')}
          aria-pressed={muted}
          className={`min-w-[40px] min-h-[40px] rounded-xl border flex items-center justify-center cursor-pointer ${
            muted ? 'bg-raised border-accent text-accent' : 'bg-page border-line text-fg'
          }`}
        >
          {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>

        {isVideo && onToggleCamera && (
          <button
            type="button"
            onClick={onToggleCamera}
            aria-label={cameraOff ? t('calls.cameraOn') : t('calls.cameraOff')}
            aria-pressed={cameraOff}
            className={`min-w-[40px] min-h-[40px] rounded-xl border flex items-center justify-center cursor-pointer ${
              cameraOff ? 'bg-raised border-accent text-accent' : 'bg-page border-line text-fg'
            }`}
          >
            {cameraOff ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
          </button>
        )}

        {screenSharing && screenAudioActive && onToggleScreenAudioMute && (
          <button
            type="button"
            onClick={onToggleScreenAudioMute}
            aria-label={screenAudioMuted ? t('calls.unmuteScreenAudio') : t('calls.muteScreenAudio')}
            aria-pressed={screenAudioMuted}
            className={`min-w-[40px] min-h-[40px] rounded-xl border flex items-center justify-center cursor-pointer ${
              screenAudioMuted ? 'bg-raised border-accent text-accent' : 'bg-page border-line text-fg'
            }`}
          >
            {screenAudioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        )}

        {(canShareScreen || screenSharing) && (
          <button
            type="button"
            onClick={onToggleScreenShare}
            aria-label={screenSharing ? t('calls.stopScreenShare') : t('calls.shareScreen')}
            aria-pressed={screenSharing}
            className={`min-w-[40px] min-h-[40px] rounded-xl border flex items-center justify-center cursor-pointer ${
              screenSharing ? 'bg-raised border-accent text-accent' : 'bg-page border-line text-fg'
            }`}
          >
            {screenSharing ? (
              <MonitorOff className="w-4 h-4" />
            ) : (
              <MonitorUp className="w-4 h-4" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={onExpand}
          aria-label={t('calls.expand')}
          className="min-w-[40px] min-h-[40px] rounded-xl bg-page border border-line text-fg flex items-center justify-center cursor-pointer"
        >
          <Maximize2 className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onHangUp}
          aria-label={t('calls.hangUp')}
          className="min-w-[40px] min-h-[40px] rounded-xl bg-accent-alt border border-line text-fg flex items-center justify-center cursor-pointer"
        >
          <PhoneOff className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

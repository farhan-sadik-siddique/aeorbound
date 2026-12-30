import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Mic,
  MicOff,
  Minimize2,
  MonitorOff,
  MonitorUp,
  Phone,
  PhoneOff,
  RefreshCw,
  SwitchCamera,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import type { CallMachineState } from './callStateMachine';
import {
  computeElapsedCallSeconds,
  formatElapsedTimer,
  type CallErrorCode,
  type CallKind,
} from './callTypes';
import { CoPlayDock } from './CoPlayDock';

interface CallOverlayProps {
  partnerName: string;
  callState: CallMachineState;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  muted: boolean;
  cameraOff: boolean;
  screenSharing?: boolean;
  screenAudioActive?: boolean;
  screenAudioMuted?: boolean;
  screenAudioUnavailable?: boolean;
  canShareScreen?: boolean;
  hasMultipleCameras?: boolean;
  minimized?: boolean;
  previewMode?: boolean;
  onAccept: (kindOverride?: CallKind) => void;
  onDecline: () => void;
  onHangUp: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onToggleScreenShare?: () => void;
  onToggleScreenAudioMute?: () => void;
  onSwitchCamera: () => void;
  onReconnect?: () => void;
  onToggleMinimized?: () => void;
  onClearError?: () => void;
  onDismiss: () => void;
}

export function CallOverlay({
  partnerName,
  callState,
  localStream,
  remoteStream,
  muted,
  cameraOff,
  screenSharing = false,
  screenAudioActive = false,
  screenAudioMuted = false,
  screenAudioUnavailable = false,
  canShareScreen = false,
  hasMultipleCameras = false,
  minimized = false,
  previewMode = false,
  onAccept,
  onDecline,
  onHangUp,
  onToggleMute,
  onToggleCamera,
  onToggleScreenShare,
  onToggleScreenAudioMute,
  onSwitchCamera,
  onReconnect,
  onToggleMinimized,
  onClearError,
  onDismiss,
}: CallOverlayProps) {
  const { t } = useI18n();
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  const isVideo = callState.kind === 'video';
  const hasRemoteVideo = isVideo || callState.remoteMediaState.screenSharing;
  const isDockActive =
    minimized &&
    callState.phase !== 'incoming' &&
    callState.phase !== 'ended' &&
    callState.phase !== 'idle';

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, isVideo, isDockActive]);

  useEffect(() => {
    if (hasRemoteVideo && remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = hasRemoteVideo && !isDockActive ? null : remoteStream;
    }
  }, [remoteStream, hasRemoteVideo, isDockActive]);

  useEffect(() => {
    if (
      (callState.phase !== 'connected' && callState.phase !== 'reconnecting') ||
      callState.connectedAtMs === null
    ) {
      setElapsedSec(0);
      return;
    }
    const update = () => {
      setElapsedSec(computeElapsedCallSeconds(callState.connectedAtMs, Date.now()));
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [callState.connectedAtMs, callState.phase]);

  if (callState.phase === 'idle') return null;

  function statusText(): string {
    if (callState.phase === 'outgoing') return t('calls.ringingOut');
    if (callState.phase === 'incoming') {
      return isVideo ? t('calls.incomingVideo') : t('calls.incomingVoice');
    }
    if (callState.phase === 'connecting') return t('calls.connecting');
    if (callState.phase === 'reconnecting') return t('calls.reconnecting');
    if (callState.phase === 'connected') return formatElapsedTimer(elapsedSec);
    switch (callState.endReason) {
      case 'declined':
        return t('calls.endedDeclined');
      case 'missed':
        return t('calls.endedMissed');
      case 'canceled':
        return t('calls.endedCanceled');
      case 'failed':
        return t('calls.endedFailed');
      default:
        return t('calls.ended');
    }
  }

  function formatError(code: CallErrorCode | null, fallback: string | null): string | null {
    if (!code && !fallback) return null;
    switch (code) {
      case 'permission_denied':
        return t('calls.errorPermissionDenied');
      case 'partner_offline':
        return t('calls.errorPartnerOffline');
      case 'ice_disconnected':
        return t('calls.errorIceDisconnected');
      case 'screen_share_unavailable':
        return t('calls.screenShareUnavailable');
      case 'negotiation_failed':
        return t('calls.errorNegotiationFailed');
      case 'call_failed':
        return fallback || t('calls.errorGeneric');
      default:
        return fallback;
    }
  }

  const errorBannerText = formatError(callState.errorCode, callState.errorMessage);
  const showReconnectButton =
    callState.phase === 'reconnecting' || callState.errorCode === 'ice_disconnected';

  // Persistent hidden audio keeps remote audio alive while docked over games.
  const keepAliveAudio = (
    <audio
      ref={remoteAudioRef}
      autoPlay
      playsInline
      className="hidden"
      aria-hidden="true"
    />
  );

  if (isDockActive) {
    return (
      <>
        {keepAliveAudio}
        <CoPlayDock
          partnerName={partnerName}
          statusText={statusText()}
          muted={muted}
          cameraOff={cameraOff}
          isVideo={isVideo}
          screenSharing={screenSharing}
          screenAudioActive={screenAudioActive}
          screenAudioMuted={screenAudioMuted}
          partnerSharingScreen={callState.remoteMediaState.screenSharing}
          canShareScreen={canShareScreen && Boolean(onToggleScreenShare)}
          reconnecting={callState.phase === 'reconnecting'}
          previewBadge={previewMode ? t('calls.previewBadge') : undefined}
          onToggleMute={onToggleMute}
          onToggleCamera={onToggleCamera}
          onToggleScreenShare={() => onToggleScreenShare?.()}
          onToggleScreenAudioMute={onToggleScreenAudioMute}
          onExpand={() => onToggleMinimized?.()}
          onHangUp={onHangUp}
        />
      </>
    );
  }

  // Incoming call renders as a crisp non-blocking banner at the top.
  if (callState.phase === 'incoming') {
    return (
      <div
        role="dialog"
        aria-modal="false"
        aria-label={t('calls.dialogAria', { partner: partnerName })}
        className="fixed top-4 left-3 right-3 z-50 mx-auto max-w-lg surface-card border border-accent rounded-2xl p-4 shadow-lg space-y-3"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs uppercase tracking-wider text-accent">
              {isVideo ? t('calls.incomingVideo') : t('calls.incomingVoice')}
            </p>
            <h2 className="font-display text-xl font-semibold text-fg truncate">
              {partnerName}
            </h2>
          </div>
          <span className="w-10 h-10 rounded-full bg-raised border border-accent flex items-center justify-center shrink-0">
            {isVideo ? (
              <Video className="w-5 h-5 text-accent" />
            ) : (
              <Phone className="w-5 h-5 text-accent" />
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onDecline}
            aria-label={t('calls.decline')}
            className="min-h-[44px] px-4 rounded-xl bg-accent-alt border border-line text-fg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <PhoneOff className="w-4 h-4" />
            <span>{t('calls.decline')}</span>
          </button>

          {isVideo ? (
            <>
              <button
                type="button"
                onClick={() => onAccept('voice')}
                aria-label={t('calls.acceptAudio')}
                className="min-h-[44px] px-3.5 rounded-xl btn-secondary text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Phone className="w-4 h-4" />
                <span>{t('calls.acceptAudio')}</span>
              </button>
              <button
                type="button"
                onClick={() => onAccept('video')}
                aria-label={t('calls.acceptVideo')}
                className="min-h-[44px] px-4 rounded-xl btn-primary text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Video className="w-4 h-4" />
                <span>{t('calls.acceptVideo')}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onAccept('voice')}
              aria-label={t('calls.accept')}
              className="min-h-[44px] px-4 rounded-xl btn-primary text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Phone className="w-4 h-4" />
              <span>{t('calls.accept')}</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('calls.dialogAria', { partner: partnerName })}
      className="fixed inset-0 z-50 bg-page/95 flex flex-col items-center justify-between p-5"
    >
      {keepAliveAudio}

      <div className="w-full max-w-md space-y-2 text-center pt-2 relative">
        {onToggleMinimized && callState.phase !== 'ended' && (
          <button
            type="button"
            onClick={onToggleMinimized}
            aria-label={t('calls.minimize')}
            className="absolute right-0 top-1 min-w-[44px] min-h-[44px] rounded-xl bg-surface border border-line text-fg hover:border-accent flex items-center justify-center cursor-pointer"
          >
            <Minimize2 className="w-4 h-4" />
          </button>
        )}

        <p className="text-xs uppercase tracking-wider text-accent">
          {isVideo ? t('calls.videoCall') : t('calls.voiceCall')}
        </p>
        {previewMode && (
          <span className="inline-block text-[11px] px-2.5 py-0.5 rounded-full bg-raised border border-line text-muted">
            {t('calls.previewBadge')}
          </span>
        )}
        <h2 className="font-display text-2xl font-semibold text-fg break-words px-12">
          {partnerName}
        </h2>
        <p role="status" className="text-sm text-muted tabular-nums">
          {statusText()}
        </p>

        {(screenSharing ||
          callState.remoteMediaState.screenSharing ||
          callState.remoteMediaState.muted ||
          callState.remoteMediaState.cameraOff) &&
          callState.phase !== 'ended' && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
              {screenSharing && (
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-raised border border-accent text-accent">
                  {screenAudioActive ? t('calls.screenAudioLive') : t('calls.sharingBadge')}
                </span>
              )}
              {screenSharing && screenAudioUnavailable && !screenAudioActive && (
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-surface border border-line text-muted">
                  {t('calls.screenAudioVideoOnly')}
                </span>
              )}
              {callState.remoteMediaState.screenSharing && (
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-raised border border-accent text-accent">
                  {t('calls.partnerSharingBadge', { partner: partnerName })}
                </span>
              )}
              {callState.remoteMediaState.muted && (
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-surface border border-line text-muted">
                  {t('calls.partnerMutedBadge')}
                </span>
              )}
              {isVideo && callState.remoteMediaState.cameraOff && (
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-surface border border-line text-muted">
                  {t('calls.partnerCameraOffBadge')}
                </span>
              )}
            </div>
          )}

        {!callState.relayAvailable && callState.phase !== 'ended' && (
          <div className="rounded-xl bg-raised border border-line px-3 py-2 text-xs text-muted flex items-start gap-2 text-left">
            <AlertTriangle className="w-4 h-4 text-accent shrink-0 mt-0.5" />
            <span className="break-words">
              {callState.relayWarning || t('calls.stunOnlyWarning')}
            </span>
          </div>
        )}

        {errorBannerText && (
          <div
            role="alert"
            className="text-xs text-fg bg-accent-alt border border-line rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-left"
          >
            <span className="break-words min-w-0 flex-1">{errorBannerText}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              {showReconnectButton && onReconnect && callState.phase !== 'ended' && (
                <button
                  type="button"
                  onClick={onReconnect}
                  className="min-h-[36px] px-2.5 rounded-lg bg-raised border border-accent text-fg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t('calls.reconnect')}</span>
                </button>
              )}
              {onClearError && callState.phase !== 'ended' && (
                <button
                  type="button"
                  onClick={onClearError}
                  aria-label={t('calls.dismissError')}
                  className="min-w-[36px] min-h-[36px] rounded-lg bg-surface border border-line text-fg flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="w-full max-w-md flex-1 flex items-center justify-center my-4 min-h-0">
        {hasRemoteVideo ? (
          <div className="relative w-full h-full max-h-[60vh] rounded-2xl overflow-hidden bg-surface border border-line">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="w-full h-full object-cover"
            />
            {!remoteStream && (
              <div className="absolute inset-0 flex items-center justify-center text-xs text-muted px-4 text-center">
                {t('calls.waitingVideo')}
              </div>
            )}
            {isVideo && (
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="w-24 h-32 object-cover rounded-xl border border-line bg-raised absolute bottom-3 right-3"
              />
            )}
          </div>
        ) : (
          <div className="w-28 h-28 rounded-full bg-surface border border-accent flex items-center justify-center">
            <Phone className="w-10 h-10 text-accent" />
          </div>
        )}
      </div>

      <div
        className="w-full max-w-md pb-4 flex flex-wrap items-center justify-center gap-3"
        style={{ paddingBottom: 'calc(1rem + var(--vv-keyboard-inset, 0px))' }}
      >
        {callState.phase === 'ended' ? (
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[44px] px-5 rounded-xl btn-secondary text-xs font-semibold flex items-center gap-2 cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>{t('calls.close')}</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? t('calls.unmute') : t('calls.mute')}
              aria-pressed={muted}
              className={`min-w-[52px] min-h-[52px] rounded-full border flex items-center justify-center cursor-pointer ${
                muted ? 'bg-raised border-accent text-accent' : 'bg-surface border-line text-fg'
              }`}
            >
              {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            {isVideo && (
              <button
                type="button"
                onClick={onToggleCamera}
                aria-label={cameraOff ? t('calls.cameraOn') : t('calls.cameraOff')}
                aria-pressed={cameraOff}
                className={`min-w-[52px] min-h-[52px] rounded-full border flex items-center justify-center cursor-pointer ${
                  cameraOff
                    ? 'bg-raised border-accent text-accent'
                    : 'bg-surface border-line text-fg'
                }`}
              >
                {cameraOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
              </button>
            )}

            {isVideo && hasMultipleCameras && !screenSharing && (
              <button
                type="button"
                onClick={onSwitchCamera}
                aria-label={t('calls.switchCamera')}
                className="min-w-[52px] min-h-[52px] rounded-full bg-surface border border-line text-fg flex items-center justify-center cursor-pointer"
              >
                <SwitchCamera className="w-5 h-5" />
              </button>
            )}

            {screenSharing && screenAudioActive && onToggleScreenAudioMute && (
              <button
                type="button"
                onClick={onToggleScreenAudioMute}
                aria-label={screenAudioMuted ? t('calls.unmuteScreenAudio') : t('calls.muteScreenAudio')}
                aria-pressed={screenAudioMuted}
                className={`min-w-[52px] min-h-[52px] rounded-full border flex items-center justify-center cursor-pointer ${
                  screenAudioMuted
                    ? 'bg-raised border-accent text-accent'
                    : 'bg-surface border-line text-fg'
                }`}
              >
                {screenAudioMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              </button>
            )}

            {(canShareScreen || screenSharing) && onToggleScreenShare && (
              <button
                type="button"
                onClick={onToggleScreenShare}
                aria-label={screenSharing ? t('calls.stopScreenShare') : t('calls.shareScreen')}
                aria-pressed={screenSharing}
                className={`min-w-[52px] min-h-[52px] rounded-full border flex items-center justify-center cursor-pointer ${
                  screenSharing
                    ? 'bg-raised border-accent text-accent'
                    : 'bg-surface border-line text-fg'
                }`}
              >
                {screenSharing ? (
                  <MonitorOff className="w-5 h-5" />
                ) : (
                  <MonitorUp className="w-5 h-5" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onHangUp}
              aria-label={t('calls.hangUp')}
              className="min-w-[60px] min-h-[60px] rounded-full bg-accent-alt border border-line text-fg flex items-center justify-center cursor-pointer"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

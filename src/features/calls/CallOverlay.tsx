import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  SwitchCamera,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import type { CallMachineState } from './callStateMachine';
import { computeElapsedCallSeconds, formatElapsedTimer } from './callTypes';

interface CallOverlayProps {
  partnerName: string;
  callState: CallMachineState;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  muted: boolean;
  cameraOff: boolean;
  onAccept: () => void;
  onDecline: () => void;
  onHangUp: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onSwitchCamera: () => void;
  onDismiss: () => void;
}

export function CallOverlay({
  partnerName,
  callState,
  localStream,
  remoteStream,
  muted,
  cameraOff,
  onAccept,
  onDecline,
  onHangUp,
  onToggleMute,
  onToggleCamera,
  onSwitchCamera,
  onDismiss,
}: CallOverlayProps) {
  const { t } = useI18n();
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  const isVideo = callState.kind === 'video';

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, isVideo]);

  useEffect(() => {
    if (isVideo && remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
    if (!isVideo && remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = remoteStream;
    }
  }, [remoteStream, isVideo]);

  useEffect(() => {
    if (callState.phase !== 'connected' || callState.connectedAtMs === null) {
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('calls.dialogAria', { partner: partnerName })}
      className="fixed inset-0 z-50 bg-page/95 flex flex-col items-center justify-between p-5"
    >
      <div className="w-full max-w-md space-y-2 text-center pt-4">
        <p className="text-xs uppercase tracking-wider text-accent">
          {isVideo ? t('calls.videoCall') : t('calls.voiceCall')}
        </p>
        <h2 className="font-display text-2xl font-semibold text-fg break-words">
          {partnerName}
        </h2>
        <p role="status" className="text-sm text-muted">
          {statusText()}
        </p>
        {!callState.relayAvailable && callState.phase !== 'ended' && (
          <div className="rounded-xl bg-raised border border-line px-3 py-2 text-xs text-muted flex items-start gap-2 text-left">
            <AlertTriangle className="w-4 h-4 text-accent shrink-0 mt-0.5" />
            <span className="break-words">
              {callState.relayWarning || t('calls.stunOnlyWarning')}
            </span>
          </div>
        )}
        {callState.errorMessage && (
          <p role="alert" className="text-xs text-fg bg-accent-alt border border-line rounded-xl px-3 py-2 break-words">
            {callState.errorMessage}
          </p>
        )}
      </div>

      <div className="w-full max-w-md flex-1 flex items-center justify-center my-4 min-h-0">
        {isVideo ? (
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
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="w-24 h-32 object-cover rounded-xl border border-line bg-raised absolute bottom-3 right-3"
            />
          </div>
        ) : (
          <div className="w-28 h-28 rounded-full bg-surface border border-accent flex items-center justify-center">
            <Phone className="w-10 h-10 text-accent" />
            <audio ref={remoteAudioRef} autoPlay playsInline />
          </div>
        )}
      </div>

      <div className="w-full max-w-md pb-4 flex flex-wrap items-center justify-center gap-3">
        {callState.phase === 'incoming' ? (
          <>
            <button
              type="button"
              onClick={onDecline}
              aria-label={t('calls.decline')}
              className="min-w-[60px] min-h-[60px] rounded-full bg-accent-alt border border-line text-fg flex items-center justify-center cursor-pointer"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={onAccept}
              aria-label={t('calls.accept')}
              className="min-w-[60px] min-h-[60px] rounded-full btn-primary flex items-center justify-center cursor-pointer"
            >
              {isVideo ? <Video className="w-6 h-6" /> : <Phone className="w-6 h-6" />}
            </button>
          </>
        ) : callState.phase === 'ended' ? (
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
              className={`min-w-[52px] min-h-[52px] rounded-full border flex items-center justify-center cursor-pointer ${
                muted ? 'bg-raised border-accent text-accent' : 'bg-surface border-line text-fg'
              }`}
            >
              {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            {isVideo && (
              <>
                <button
                  type="button"
                  onClick={onToggleCamera}
                  aria-label={cameraOff ? t('calls.cameraOn') : t('calls.cameraOff')}
                  className={`min-w-[52px] min-h-[52px] rounded-full border flex items-center justify-center cursor-pointer ${
                    cameraOff
                      ? 'bg-raised border-accent text-accent'
                      : 'bg-surface border-line text-fg'
                  }`}
                >
                  {cameraOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
                </button>
                <button
                  type="button"
                  onClick={onSwitchCamera}
                  aria-label={t('calls.switchCamera')}
                  className="min-w-[52px] min-h-[52px] rounded-full bg-surface border border-line text-fg flex items-center justify-center cursor-pointer"
                >
                  <SwitchCamera className="w-5 h-5" />
                </button>
              </>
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

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  subscribePrivateChannel,
  type PrivateChannelController,
} from '../../lib/realtimeAuth';
import { supabase } from '../../lib/supabase';
import { createCallRecord, fetchTurnCredentials, updateCallStatus } from './callRepo';
import {
  INITIAL_CALL_STATE,
  callStateReducer,
  type CallMachineState,
} from './callStateMachine';
import {
  CALL_ENDED_AUTO_DISMISS_MS,
  CALL_RING_TIMEOUT_MS,
  canScreenShare,
  classifyMediaError,
  isInviteStale,
  isSignalForCoupleAndPartner,
  isValidCallKind,
  type BaseCallSignalPayload,
  type CallEndReason,
  type CallHangupPayload,
  type CallIcePayload,
  type CallInvitePayload,
  type CallKind,
  type CallMediaStatePayload,
  type CallSdpPayload,
  type CallSignalEvent,
  type CameraFacingMode,
} from './callTypes';
import type { WebRtcCallSession } from './webrtcSession';

interface UseCoupleCallsOptions {
  coupleId: string | null;
  userId: string | null;
}

export interface CoupleCallsController {
  callState: CallMachineState;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  muted: boolean;
  cameraOff: boolean;
  screenSharing: boolean;
  screenAudioActive: boolean;
  screenAudioMuted: boolean;
  screenAudioUnavailable: boolean;
  canShareScreen: boolean;
  hasMultipleCameras: boolean;
  minimized: boolean;
  facingMode: CameraFacingMode;
  callLogVersion: number;
  startCall: (kind: CallKind) => Promise<void>;
  acceptCall: (kindOverride?: CallKind) => Promise<void>;
  declineCall: () => Promise<void>;
  hangUp: () => Promise<void>;
  toggleMute: () => void;
  toggleCamera: () => void;
  toggleScreenShare: () => Promise<void>;
  toggleScreenAudioMute: () => void;
  switchCamera: () => Promise<void>;
  reconnectCall: () => Promise<void>;
  toggleMinimized: () => void;
  setMinimized: (next: boolean) => void;
  clearError: () => void;
  dismissSummary: () => void;
}

/**
 * Lightweight app-level WebRTC signaling listener scoped strictly to the
 * private couple channel `calls-<couple_id>`. Dynamically imports
 * webrtcSession.ts only when a call is actually started or accepted so the
 * initial entry bundle stays small.
 */
export function useCoupleCalls({
  coupleId,
  userId,
}: UseCoupleCallsOptions): CoupleCallsController {
  const [callState, dispatch] = useReducer(callStateReducer, INITIAL_CALL_STATE);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [screenAudioActive, setScreenAudioActive] = useState(false);
  const [screenAudioMuted, setScreenAudioMuted] = useState(false);
  const [screenAudioUnavailable, setScreenAudioUnavailable] = useState(false);
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [facingMode, setFacingMode] = useState<CameraFacingMode>('user');
  const [callLogVersion, setCallLogVersion] = useState(0);

  const canShareScreen = canScreenShare();

  const stateRef = useRef(callState);
  const mediaRef = useRef({ muted: false, cameraOff: false, screenSharing: false });
  const channelRef = useRef<RealtimeChannel | null>(null);
  const channelControllerRef = useRef<PrivateChannelController | null>(null);
  const sessionRef = useRef<WebRtcCallSession | null>(null);
  const ringTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingOfferRef = useRef<{ callId: string; sdp: RTCSessionDescriptionInit } | null>(null);
  const pendingIceRef = useRef<Array<{ callId: string; candidate: RTCIceCandidateInit }>>([]);
  const mountedRef = useRef(true);

  useEffect(() => {
    stateRef.current = callState;
  }, [callState]);

  useEffect(() => {
    mediaRef.current = { muted, cameraOff, screenSharing };
  }, [muted, cameraOff, screenSharing]);

  const clearTimers = useCallback(() => {
    if (ringTimerRef.current !== null) {
      clearTimeout(ringTimerRef.current);
      ringTimerRef.current = null;
    }
    if (dismissTimerRef.current !== null) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
  }, []);

  const teardownMedia = useCallback(() => {
    if (sessionRef.current) {
      sessionRef.current.close();
      sessionRef.current = null;
    }
    pendingOfferRef.current = null;
    pendingIceRef.current = [];
    if (mountedRef.current) {
      setLocalStream(null);
      setRemoteStream(null);
      setMuted(false);
      setCameraOff(false);
      setScreenSharing(false);
      setScreenAudioActive(false);
      setScreenAudioMuted(false);
      setScreenAudioUnavailable(false);
      setHasMultipleCameras(false);
      setMinimized(false);
      setFacingMode('user');
    }
  }, []);

  const sendSignal = useCallback(
    <T extends BaseCallSignalPayload>(event: CallSignalEvent, payload: T): boolean => {
      const channel = channelRef.current;
      if (!channel || !channelControllerRef.current?.isSubscribed()) {
        return false;
      }
      void channel.send({
        type: 'broadcast',
        event,
        payload,
      });
      return true;
    },
    []
  );

  const broadcastMediaState = useCallback(
    (callId: string, next: { muted: boolean; cameraOff: boolean; screenSharing: boolean }) => {
      if (!coupleId || !userId) return;
      sendSignal<CallMediaStatePayload>('call_media_state', {
        callId,
        coupleId,
        fromUserId: userId,
        sentAt: Date.now(),
        mediaState: next,
      });
    },
    [coupleId, sendSignal, userId]
  );

  const scheduleAutoDismiss = useCallback(() => {
    if (dismissTimerRef.current !== null) {
      clearTimeout(dismissTimerRef.current);
    }
    dismissTimerRef.current = setTimeout(() => {
      dismissTimerRef.current = null;
      if (mountedRef.current && stateRef.current.phase === 'ended') {
        dispatch({ type: 'RESET' });
      }
    }, CALL_ENDED_AUTO_DISMISS_MS);
  }, []);

  const finishCallLocally = useCallback(
    (
      callId: string,
      reason: CallEndReason,
      errorMessage: string | null = null,
      errorCode: CallMachineState['errorCode'] = null
    ) => {
      clearTimers();
      teardownMedia();
      dispatch({ type: 'END_CALL', callId, reason, errorCode, errorMessage });
      if (mountedRef.current) {
        setCallLogVersion((v) => v + 1);
      }
      scheduleAutoDismiss();
    },
    [clearTimers, scheduleAutoDismiss, teardownMedia]
  );

  const buildSession = useCallback(
    async (callId: string, kind: CallKind): Promise<WebRtcCallSession> => {
      const ice = await fetchTurnCredentials();
      dispatch({
        type: 'SET_ICE_STATUS',
        relayAvailable: ice.relayAvailable,
        relayWarning: ice.warning,
      });

      const { WebRtcCallSession: SessionCtor, hasMultipleVideoInputs } = await import(
        './webrtcSession'
      );
      void hasMultipleVideoInputs().then((multi) => {
        if (mountedRef.current && stateRef.current.callId === callId) {
          setHasMultipleCameras(multi);
        }
      });

      const session = new SessionCtor(kind, ice.iceServers, {
        onIceCandidate: (candidate) => {
          if (!coupleId || !userId) return;
          const payload: CallIcePayload = {
            callId,
            coupleId,
            fromUserId: userId,
            sentAt: Date.now(),
            candidate,
          };
          sendSignal('call_ice', payload);
        },
        onRemoteStream: (stream) => {
          if (mountedRef.current && stateRef.current.callId === callId) {
            setRemoteStream(stream);
          }
        },
        onScreenShareEnded: () => {
          if (mountedRef.current && stateRef.current.callId === callId) {
            setScreenSharing(false);
            setScreenAudioActive(false);
            setScreenAudioMuted(false);
            setScreenAudioUnavailable(false);
            broadcastMediaState(callId, {
              ...mediaRef.current,
              screenSharing: false,
            });
          }
        },
        onScreenAudioEnded: () => {
          if (mountedRef.current && stateRef.current.callId === callId) {
            setScreenAudioActive(false);
            setScreenAudioMuted(false);
            setScreenAudioUnavailable(true);
          }
        },
        onNegotiationOffer: (offer) => {
          if (!coupleId || !userId) return;
          sendSignal<CallSdpPayload>('call_offer', {
            callId,
            coupleId,
            fromUserId: userId,
            sentAt: Date.now(),
            sdp: offer,
          });
        },
        onConnectionStateChange: (connState) => {
          if (stateRef.current.callId !== callId) return;
          if (connState === 'connected') {
            dispatch({ type: 'CONNECTED', callId, atMs: Date.now() });
            broadcastMediaState(callId, mediaRef.current);
          } else if (connState === 'disconnected') {
            dispatch({ type: 'RECONNECTING', callId });
          } else if (connState === 'failed') {
            void updateCallStatus({ callId, status: 'failed', setEndedAt: true });
            if (coupleId && userId) {
              const hangupPayload: CallHangupPayload = {
                callId,
                coupleId,
                fromUserId: userId,
                sentAt: Date.now(),
                reason: 'failed',
              };
              sendSignal('call_hangup', hangupPayload);
            }
            finishCallLocally(
              callId,
              'failed',
              'Connection failed. Check network or relay settings.',
              'ice_disconnected'
            );
          }
        },
      });
      return session;
    },
    [broadcastMediaState, coupleId, finishCallLocally, sendSignal, userId]
  );

  const startCall = useCallback(
    async (kind: CallKind) => {
      if (!coupleId || !userId) return;
      const current = stateRef.current;
      if (current.phase !== 'idle' && current.phase !== 'ended') return;

      clearTimers();
      teardownMedia();

      let callId = '';
      try {
        const record = await createCallRecord({ coupleId, callerId: userId, kind });
        callId = record.id;
        dispatch({ type: 'START_OUTGOING', callId, kind });
        setCallLogVersion((v) => v + 1);

        const session = await buildSession(callId, kind);
        sessionRef.current = session;
        const stream = await session.startLocalMedia('user');
        if (stateRef.current.callId !== callId || stateRef.current.phase !== 'outgoing') {
          session.close();
          if (sessionRef.current === session) sessionRef.current = null;
          return;
        }
        if (mountedRef.current) setLocalStream(stream);

        const ready =
          (await channelControllerRef.current?.waitUntilSubscribed(3500)) ?? false;
        if (stateRef.current.callId !== callId || stateRef.current.phase !== 'outgoing') {
          return;
        }
        const invitePayload: CallInvitePayload = {
          callId,
          coupleId,
          fromUserId: userId,
          sentAt: Date.now(),
          kind,
          expiresAtMs: Date.parse(record.expires_at),
        };
        if (!ready || !sendSignal('call_invite', invitePayload)) {
          dispatch({
            type: 'SET_ERROR',
            callId,
            errorCode: 'ice_disconnected',
            errorMessage: 'Signaling channel is reconnecting. Please wait a moment and try again.',
          });
        }

        ringTimerRef.current = setTimeout(() => {
          ringTimerRef.current = null;
          if (stateRef.current.callId === callId && stateRef.current.phase === 'outgoing') {
            void updateCallStatus({ callId, status: 'missed', setEndedAt: true });
            sendSignal<CallHangupPayload>('call_hangup', {
              callId,
              coupleId,
              fromUserId: userId,
              sentAt: Date.now(),
              reason: 'missed',
            });
            finishCallLocally(callId, 'missed', null, 'partner_offline');
          }
        }, CALL_RING_TIMEOUT_MS);
      } catch (err) {
        if (callId) {
          void updateCallStatus({ callId, status: 'failed', setEndedAt: true });
          const errorCode = classifyMediaError(err);
          finishCallLocally(
            callId,
            'failed',
            err instanceof Error ? err.message : 'Could not start call.',
            errorCode
          );
        } else {
          teardownMedia();
        }
      }
    },
    [buildSession, clearTimers, coupleId, finishCallLocally, sendSignal, teardownMedia, userId]
  );

  const acceptCall = useCallback(
    async (kindOverride?: CallKind) => {
      if (!coupleId || !userId) return;
      const current = stateRef.current;
      if (current.phase !== 'incoming' || !current.callId) return;
      const callId = current.callId;
      const kind = kindOverride ?? current.kind;

      clearTimers();
      dispatch({ type: 'ACCEPT_INCOMING', callId });

      try {
        const session = await buildSession(callId, kind);
        sessionRef.current = session;
        const stream = await session.startLocalMedia('user');
        if (stateRef.current.callId !== callId || stateRef.current.phase !== 'connecting') {
          session.close();
          if (sessionRef.current === session) sessionRef.current = null;
          return;
        }
        if (mountedRef.current) {
          setLocalStream(stream);
          if (kind === 'voice' && current.kind === 'video') {
            setCameraOff(true);
          }
        }

        await updateCallStatus({ callId, status: 'answered' });
        sendSignal('call_accept', {
          callId,
          coupleId,
          fromUserId: userId,
          sentAt: Date.now(),
        });
        setCallLogVersion((v) => v + 1);

        const pendingOffer = pendingOfferRef.current;
        if (pendingOffer && pendingOffer.callId === callId) {
          pendingOfferRef.current = null;
          const answer = await session.handleOfferAndCreateAnswer(pendingOffer.sdp);
          sendSignal<CallSdpPayload>('call_answer', {
            callId,
            coupleId,
            fromUserId: userId,
            sentAt: Date.now(),
            sdp: answer,
          });
        }

        const queuedIce = pendingIceRef.current.filter((item) => item.callId === callId);
        pendingIceRef.current = pendingIceRef.current.filter((item) => item.callId !== callId);
        for (const item of queuedIce) {
          await session.addRemoteIceCandidate(item.candidate);
        }
      } catch (err) {
        void updateCallStatus({ callId, status: 'failed', setEndedAt: true });
        sendSignal<CallHangupPayload>('call_hangup', {
          callId,
          coupleId,
          fromUserId: userId,
          sentAt: Date.now(),
          reason: 'failed',
        });
        const errorCode = classifyMediaError(err);
        finishCallLocally(
          callId,
          'failed',
          err instanceof Error ? err.message : 'Could not access microphone or camera.',
          errorCode
        );
      }
    },
    [buildSession, clearTimers, coupleId, finishCallLocally, sendSignal, userId]
  );

  const declineCall = useCallback(async () => {
    if (!coupleId || !userId) return;
    const current = stateRef.current;
    if (current.phase !== 'incoming' || !current.callId) return;
    const callId = current.callId;

    void updateCallStatus({ callId, status: 'declined', setEndedAt: true });
    sendSignal('call_decline', {
      callId,
      coupleId,
      fromUserId: userId,
      sentAt: Date.now(),
    });
    finishCallLocally(callId, 'declined');
  }, [coupleId, finishCallLocally, sendSignal, userId]);

  const hangUp = useCallback(async () => {
    if (!coupleId || !userId) return;
    const current = stateRef.current;
    if (!current.callId || current.phase === 'idle' || current.phase === 'ended') return;
    const callId = current.callId;

    let reason: CallEndReason = 'hangup';
    if (current.phase === 'outgoing') {
      reason = 'canceled';
      void updateCallStatus({ callId, status: 'missed', setEndedAt: true });
    } else if (current.phase === 'incoming') {
      reason = 'declined';
      void updateCallStatus({ callId, status: 'declined', setEndedAt: true });
    } else {
      void updateCallStatus({ callId, status: 'answered', setEndedAt: true });
    }

    sendSignal<CallHangupPayload>('call_hangup', {
      callId,
      coupleId,
      fromUserId: userId,
      sentAt: Date.now(),
      reason,
    });
    finishCallLocally(callId, reason);
  }, [coupleId, finishCallLocally, sendSignal, userId]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      sessionRef.current?.setMuted(next);
      const callId = stateRef.current.callId;
      if (callId) {
        broadcastMediaState(callId, { ...mediaRef.current, muted: next });
      }
      return next;
    });
  }, [broadcastMediaState]);

  const toggleCamera = useCallback(() => {
    setCameraOff((prev) => {
      const next = !prev;
      sessionRef.current?.setCameraEnabled(!next);
      const callId = stateRef.current.callId;
      if (callId) {
        broadcastMediaState(callId, { ...mediaRef.current, cameraOff: next });
      }
      return next;
    });
  }, [broadcastMediaState]);

  const toggleScreenShare = useCallback(async () => {
    const callId = stateRef.current.callId;
    const session = sessionRef.current;
    if (!callId || !session) return;

    if (!canShareScreen) {
      dispatch({ type: 'SET_ERROR', callId, errorCode: 'screen_share_unavailable' });
      return;
    }

    if (screenSharing) {
      await session.stopScreenShare();
      if (mountedRef.current) {
        setScreenSharing(false);
        setScreenAudioActive(false);
        setScreenAudioMuted(false);
        setScreenAudioUnavailable(false);
      }
      broadcastMediaState(callId, { ...mediaRef.current, screenSharing: false });
      return;
    }

    try {
      const stream = await session.startScreenShare();
      if (!stream) return;
      const hasAudio = session.hasScreenAudio();
      if (mountedRef.current) {
        setScreenSharing(true);
        setScreenAudioActive(hasAudio);
        setScreenAudioMuted(false);
        setScreenAudioUnavailable(!hasAudio);
      }
      dispatch({ type: 'SET_ERROR', callId, errorCode: null });
      broadcastMediaState(callId, { ...mediaRef.current, screenSharing: true });
    } catch (err) {
      const code = classifyMediaError(err);
      dispatch({
        type: 'SET_ERROR',
        callId,
        errorCode: code === 'permission_denied' ? 'permission_denied' : 'screen_share_unavailable',
        errorMessage: err instanceof Error ? err.message : null,
      });
    }
  }, [broadcastMediaState, canShareScreen, screenSharing]);

  const toggleScreenAudioMute = useCallback(() => {
    setScreenAudioMuted((prev) => {
      const next = !prev;
      sessionRef.current?.setScreenAudioMuted(next);
      return next;
    });
  }, []);

  const switchCamera = useCallback(async () => {
    const next = await sessionRef.current?.switchCamera();
    if (next && mountedRef.current) {
      setFacingMode(next);
    }
  }, []);

  const reconnectCall = useCallback(async () => {
    const callId = stateRef.current.callId;
    const session = sessionRef.current;
    if (!callId || !session || !coupleId || !userId) return;
    try {
      const offer = await session.restartIce();
      if (!offer) return;
      sendSignal<CallSdpPayload>('call_offer', {
        callId,
        coupleId,
        fromUserId: userId,
        sentAt: Date.now(),
        sdp: offer,
      });
    } catch {
      dispatch({ type: 'SET_ERROR', callId, errorCode: 'negotiation_failed' });
    }
  }, [coupleId, sendSignal, userId]);

  const toggleMinimized = useCallback(() => {
    setMinimized((prev) => !prev);
  }, []);

  const clearError = useCallback(() => {
    const callId = stateRef.current.callId;
    if (callId) {
      dispatch({ type: 'SET_ERROR', callId, errorCode: null, errorMessage: null });
    }
  }, []);

  const dismissSummary = useCallback(() => {
    clearTimers();
    if (stateRef.current.phase === 'ended') {
      dispatch({ type: 'RESET' });
    }
  }, [clearTimers]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimers();
      teardownMedia();
    };
  }, [clearTimers, teardownMedia]);

  // Private couple-scoped Realtime Broadcast channel for WebRTC signaling.
  useEffect(() => {
    if (!coupleId || !userId) return;

    const controller = subscribePrivateChannel({
      createChannel: () => {
        const channel = supabase.channel(`calls-${coupleId}`, {
          config: {
            private: true,
            broadcast: { self: false },
          },
        });

        channel
          .on('broadcast', { event: 'call_invite' }, ({ payload }) => {
            const inv = payload as CallInvitePayload;
            if (!isSignalForCoupleAndPartner(inv, coupleId, userId)) return;
            if (!isValidCallKind(inv.kind)) return;
            if (isInviteStale(inv, Date.now())) return;
            const current = stateRef.current;
            if (current.phase !== 'idle' && current.phase !== 'ended') return;

            clearTimers();
            teardownMedia();
            dispatch({ type: 'RECEIVE_INCOMING', callId: inv.callId, kind: inv.kind });
            setCallLogVersion((v) => v + 1);

            ringTimerRef.current = setTimeout(() => {
              ringTimerRef.current = null;
              if (stateRef.current.callId === inv.callId && stateRef.current.phase === 'incoming') {
                finishCallLocally(inv.callId, 'missed');
              }
            }, CALL_RING_TIMEOUT_MS);
          })
          .on('broadcast', { event: 'call_accept' }, ({ payload }) => {
            const msg = payload as BaseCallSignalPayload;
            if (!isSignalForCoupleAndPartner(msg, coupleId, userId)) return;
            if (stateRef.current.callId !== msg.callId || stateRef.current.phase !== 'outgoing') {
              return;
            }
            const session = sessionRef.current;
            if (!session) return;

            if (ringTimerRef.current !== null) {
              clearTimeout(ringTimerRef.current);
              ringTimerRef.current = null;
            }
            dispatch({ type: 'REMOTE_ACCEPTED', callId: msg.callId });
            void session
              .createOffer()
              .then((offer) => {
                sendSignal<CallSdpPayload>('call_offer', {
                  callId: msg.callId,
                  coupleId,
                  fromUserId: userId,
                  sentAt: Date.now(),
                  sdp: offer,
                });
              })
              .catch(() => {
                void updateCallStatus({ callId: msg.callId, status: 'failed', setEndedAt: true });
                finishCallLocally(
                  msg.callId,
                  'failed',
                  'Could not negotiate call connection.',
                  'negotiation_failed'
                );
              });
          })
          .on('broadcast', { event: 'call_decline' }, ({ payload }) => {
            const msg = payload as BaseCallSignalPayload;
            if (!isSignalForCoupleAndPartner(msg, coupleId, userId)) return;
            if (stateRef.current.callId !== msg.callId) return;
            finishCallLocally(msg.callId, 'declined');
          })
          .on('broadcast', { event: 'call_offer' }, ({ payload }) => {
            const msg = payload as CallSdpPayload;
            if (!isSignalForCoupleAndPartner(msg, coupleId, userId)) return;
            if (stateRef.current.callId !== msg.callId || !msg.sdp) return;
            const session = sessionRef.current;
            if (!session) {
              pendingOfferRef.current = { callId: msg.callId, sdp: msg.sdp };
              return;
            }
            void session
              .handleOfferAndCreateAnswer(msg.sdp)
              .then((answer) => {
                sendSignal<CallSdpPayload>('call_answer', {
                  callId: msg.callId,
                  coupleId,
                  fromUserId: userId,
                  sentAt: Date.now(),
                  sdp: answer,
                });
              })
              .catch(() => {
                dispatch({
                  type: 'SET_ERROR',
                  callId: msg.callId,
                  errorCode: 'negotiation_failed',
                });
              });
          })
          .on('broadcast', { event: 'call_answer' }, ({ payload }) => {
            const msg = payload as CallSdpPayload;
            if (!isSignalForCoupleAndPartner(msg, coupleId, userId)) return;
            if (stateRef.current.callId !== msg.callId || !msg.sdp) return;
            const session = sessionRef.current;
            if (!session) return;
            void session.handleAnswer(msg.sdp);
          })
          .on('broadcast', { event: 'call_ice' }, ({ payload }) => {
            const msg = payload as CallIcePayload;
            if (!isSignalForCoupleAndPartner(msg, coupleId, userId)) return;
            if (stateRef.current.callId !== msg.callId || !msg.candidate) return;
            const session = sessionRef.current;
            if (!session) {
              pendingIceRef.current.push({ callId: msg.callId, candidate: msg.candidate });
              return;
            }
            void session.addRemoteIceCandidate(msg.candidate);
          })
          .on('broadcast', { event: 'call_media_state' }, ({ payload }) => {
            const msg = payload as CallMediaStatePayload;
            if (!isSignalForCoupleAndPartner(msg, coupleId, userId)) return;
            if (stateRef.current.callId !== msg.callId || !msg.mediaState) return;
            dispatch({
              type: 'SET_REMOTE_MEDIA_STATE',
              callId: msg.callId,
              mediaState: msg.mediaState,
            });
          })
          .on('broadcast', { event: 'call_hangup' }, ({ payload }) => {
            const msg = payload as CallHangupPayload;
            if (!isSignalForCoupleAndPartner(msg, coupleId, userId)) return;
            if (stateRef.current.callId !== msg.callId) return;
            finishCallLocally(msg.callId, msg.reason ?? 'hangup');
          });

        return channel;
      },
      onChannelChange: (channel) => {
        channelRef.current = channel;
      },
    });
    channelControllerRef.current = controller;

    return () => {
      channelControllerRef.current = null;
      channelRef.current = null;
      controller.dispose();
    };
  }, [clearTimers, coupleId, finishCallLocally, sendSignal, teardownMedia, userId]);

  return {
    callState,
    localStream,
    remoteStream,
    muted,
    cameraOff,
    screenSharing,
    screenAudioActive,
    screenAudioMuted,
    screenAudioUnavailable,
    canShareScreen,
    hasMultipleCameras,
    minimized,
    facingMode,
    callLogVersion,
    startCall,
    acceptCall,
    declineCall,
    hangUp,
    toggleMute,
    toggleCamera,
    toggleScreenShare,
    toggleScreenAudioMute,
    switchCamera,
    reconnectCall,
    toggleMinimized,
    setMinimized,
    clearError,
    dismissSummary,
  };
}

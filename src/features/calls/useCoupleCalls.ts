import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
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
  isInviteStale,
  isSignalForCoupleAndPartner,
  isValidCallKind,
  type BaseCallSignalPayload,
  type CallEndReason,
  type CallHangupPayload,
  type CallIcePayload,
  type CallInvitePayload,
  type CallKind,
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
  facingMode: CameraFacingMode;
  callLogVersion: number;
  startCall: (kind: CallKind) => Promise<void>;
  acceptCall: () => Promise<void>;
  declineCall: () => Promise<void>;
  hangUp: () => Promise<void>;
  toggleMute: () => void;
  toggleCamera: () => void;
  switchCamera: () => Promise<void>;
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
  const [facingMode, setFacingMode] = useState<CameraFacingMode>('user');
  const [callLogVersion, setCallLogVersion] = useState(0);

  const stateRef = useRef(callState);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const sessionRef = useRef<WebRtcCallSession | null>(null);
  const ringTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingOfferRef = useRef<{ callId: string; sdp: RTCSessionDescriptionInit } | null>(null);
  const pendingIceRef = useRef<Array<{ callId: string; candidate: RTCIceCandidateInit }>>([]);
  const mountedRef = useRef(true);

  useEffect(() => {
    stateRef.current = callState;
  }, [callState]);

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
      setFacingMode('user');
    }
  }, []);

  const sendSignal = useCallback(
    <T extends BaseCallSignalPayload>(event: CallSignalEvent, payload: T) => {
      const channel = channelRef.current;
      if (!channel) return;
      void channel.send({
        type: 'broadcast',
        event,
        payload,
      });
    },
    []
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
    (callId: string, reason: CallEndReason, errorMessage: string | null = null) => {
      clearTimers();
      teardownMedia();
      dispatch({ type: 'END_CALL', callId, reason, errorMessage });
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

      const { WebRtcCallSession: SessionCtor } = await import('./webrtcSession');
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
        onConnectionStateChange: (connState) => {
          if (stateRef.current.callId !== callId) return;
          if (connState === 'connected') {
            dispatch({ type: 'CONNECTED', callId, atMs: Date.now() });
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
            finishCallLocally(callId, 'failed', 'Connection failed. Check network or TURN relay settings.');
          }
        },
      });
      return session;
    },
    [coupleId, finishCallLocally, sendSignal, userId]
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

        const invitePayload: CallInvitePayload = {
          callId,
          coupleId,
          fromUserId: userId,
          sentAt: Date.now(),
          kind,
          expiresAtMs: Date.parse(record.expires_at),
        };
        sendSignal('call_invite', invitePayload);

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
            finishCallLocally(callId, 'missed');
          }
        }, CALL_RING_TIMEOUT_MS);
      } catch (err) {
        if (callId) {
          void updateCallStatus({ callId, status: 'failed', setEndedAt: true });
          finishCallLocally(
            callId,
            'failed',
            err instanceof Error ? err.message : 'Could not start call.'
          );
        } else {
          teardownMedia();
        }
      }
    },
    [buildSession, clearTimers, coupleId, finishCallLocally, sendSignal, teardownMedia, userId]
  );

  const acceptCall = useCallback(async () => {
    if (!coupleId || !userId) return;
    const current = stateRef.current;
    if (current.phase !== 'incoming' || !current.callId) return;
    const callId = current.callId;
    const kind = current.kind;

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
      if (mountedRef.current) setLocalStream(stream);

      await updateCallStatus({ callId, status: 'answered' });
      sendSignal('call_accept', {
        callId,
        coupleId,
        fromUserId: userId,
        sentAt: Date.now(),
      });
      setCallLogVersion((v) => v + 1);

      // Flush any early offer or ICE candidates that arrived during media setup.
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
      finishCallLocally(
        callId,
        'failed',
        err instanceof Error ? err.message : 'Could not access microphone or camera.'
      );
    }
  }, [buildSession, clearTimers, coupleId, finishCallLocally, sendSignal, userId]);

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
      return next;
    });
  }, []);

  const toggleCamera = useCallback(() => {
    setCameraOff((prev) => {
      const next = !prev;
      sessionRef.current?.setCameraEnabled(!next);
      return next;
    });
  }, []);

  const switchCamera = useCallback(async () => {
    const next = await sessionRef.current?.switchCamera();
    if (next && mountedRef.current) {
      setFacingMode(next);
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

    const channel = supabase.channel(`calls-${coupleId}`, {
      config: {
        private: true,
        broadcast: { self: false },
      },
    });
    channelRef.current = channel;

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
        if (stateRef.current.callId !== msg.callId || stateRef.current.phase !== 'outgoing') return;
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
            finishCallLocally(msg.callId, 'failed', 'Could not negotiate call connection.');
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
            void updateCallStatus({ callId: msg.callId, status: 'failed', setEndedAt: true });
            finishCallLocally(msg.callId, 'failed', 'Could not answer call offer.');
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
      .on('broadcast', { event: 'call_hangup' }, ({ payload }) => {
        const msg = payload as CallHangupPayload;
        if (!isSignalForCoupleAndPartner(msg, coupleId, userId)) return;
        if (stateRef.current.callId !== msg.callId) return;
        finishCallLocally(msg.callId, msg.reason ?? 'hangup');
      })
      .subscribe();

    return () => {
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [clearTimers, coupleId, finishCallLocally, sendSignal, teardownMedia, userId]);

  return {
    callState,
    localStream,
    remoteStream,
    muted,
    cameraOff,
    facingMode,
    callLogVersion,
    startCall,
    acceptCall,
    declineCall,
    hangUp,
    toggleMute,
    toggleCamera,
    switchCamera,
    dismissSummary,
  };
}

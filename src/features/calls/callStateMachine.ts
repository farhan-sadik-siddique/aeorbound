import {
  DEFAULT_MEDIA_STATE,
  type CallEndReason,
  type CallErrorCode,
  type CallKind,
  type CallMediaState,
  type CallPhase,
} from './callTypes';

export interface CallMachineState {
  phase: CallPhase;
  callId: string | null;
  kind: CallKind;
  direction: 'outgoing' | 'incoming' | null;
  connectedAtMs: number | null;
  endReason: CallEndReason | null;
  errorCode: CallErrorCode | null;
  errorMessage: string | null;
  relayAvailable: boolean;
  relayWarning: string | null;
  remoteMediaState: CallMediaState;
}

export const INITIAL_CALL_STATE: CallMachineState = {
  phase: 'idle',
  callId: null,
  kind: 'voice',
  direction: null,
  connectedAtMs: null,
  endReason: null,
  errorCode: null,
  errorMessage: null,
  relayAvailable: true,
  relayWarning: null,
  remoteMediaState: { ...DEFAULT_MEDIA_STATE },
};

export type CallMachineAction =
  | { type: 'START_OUTGOING'; callId: string; kind: CallKind }
  | { type: 'RECEIVE_INCOMING'; callId: string; kind: CallKind }
  | { type: 'ACCEPT_INCOMING'; callId: string }
  | { type: 'REMOTE_ACCEPTED'; callId: string }
  | { type: 'CONNECTED'; callId: string; atMs: number }
  | { type: 'RECONNECTING'; callId: string }
  | { type: 'SET_REMOTE_MEDIA_STATE'; callId: string; mediaState: CallMediaState }
  | { type: 'SET_ERROR'; callId: string; errorCode: CallErrorCode | null; errorMessage?: string | null }
  | { type: 'SET_ICE_STATUS'; relayAvailable: boolean; relayWarning: string | null }
  | {
      type: 'END_CALL';
      callId: string;
      reason: CallEndReason;
      errorCode?: CallErrorCode | null;
      errorMessage?: string | null;
    }
  | { type: 'RESET' };

/**
 * Deterministic state machine for one-to-one voice, video, and Co-Play calls.
 * Ignores out-of-order or stale events targeting a different callId.
 */
export function callStateReducer(
  state: CallMachineState,
  action: CallMachineAction
): CallMachineState {
  switch (action.type) {
    case 'START_OUTGOING': {
      if (state.phase !== 'idle' && state.phase !== 'ended') return state;
      return {
        ...INITIAL_CALL_STATE,
        phase: 'outgoing',
        callId: action.callId,
        kind: action.kind,
        direction: 'outgoing',
        remoteMediaState: { ...DEFAULT_MEDIA_STATE },
      };
    }

    case 'RECEIVE_INCOMING': {
      if (state.phase !== 'idle' && state.phase !== 'ended') return state;
      return {
        ...INITIAL_CALL_STATE,
        phase: 'incoming',
        callId: action.callId,
        kind: action.kind,
        direction: 'incoming',
        remoteMediaState: { ...DEFAULT_MEDIA_STATE },
      };
    }

    case 'ACCEPT_INCOMING': {
      if (state.phase !== 'incoming' || state.callId !== action.callId) return state;
      return {
        ...state,
        phase: 'connecting',
        errorCode: null,
        errorMessage: null,
      };
    }

    case 'REMOTE_ACCEPTED': {
      if (state.phase !== 'outgoing' || state.callId !== action.callId) return state;
      return {
        ...state,
        phase: 'connecting',
        errorCode: null,
        errorMessage: null,
      };
    }

    case 'CONNECTED': {
      if (
        state.callId !== action.callId ||
        (state.phase !== 'connecting' &&
          state.phase !== 'connected' &&
          state.phase !== 'reconnecting')
      ) {
        return state;
      }
      return {
        ...state,
        phase: 'connected',
        connectedAtMs: state.connectedAtMs ?? action.atMs,
        errorCode: null,
        errorMessage: null,
      };
    }

    case 'RECONNECTING': {
      if (
        state.callId !== action.callId ||
        (state.phase !== 'connecting' &&
          state.phase !== 'connected' &&
          state.phase !== 'reconnecting')
      ) {
        return state;
      }
      return {
        ...state,
        phase: 'reconnecting',
        errorCode: 'ice_disconnected',
      };
    }

    case 'SET_REMOTE_MEDIA_STATE': {
      if (state.callId !== action.callId || state.phase === 'idle' || state.phase === 'ended') {
        return state;
      }
      return {
        ...state,
        remoteMediaState: {
          muted: Boolean(action.mediaState.muted),
          cameraOff: Boolean(action.mediaState.cameraOff),
          screenSharing: Boolean(action.mediaState.screenSharing),
        },
      };
    }

    case 'SET_ERROR': {
      if (state.callId !== action.callId || state.phase === 'idle') return state;
      return {
        ...state,
        errorCode: action.errorCode,
        errorMessage: action.errorMessage ?? null,
      };
    }

    case 'SET_ICE_STATUS': {
      return {
        ...state,
        relayAvailable: action.relayAvailable,
        relayWarning: action.relayWarning,
      };
    }

    case 'END_CALL': {
      if (state.phase === 'idle' || state.callId !== action.callId) return state;
      return {
        ...state,
        phase: 'ended',
        endReason: action.reason,
        errorCode: action.errorCode ?? null,
        errorMessage: action.errorMessage ?? null,
      };
    }

    case 'RESET': {
      return {
        ...INITIAL_CALL_STATE,
        remoteMediaState: { ...DEFAULT_MEDIA_STATE },
      };
    }
  }
}

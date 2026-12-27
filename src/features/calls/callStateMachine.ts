import type { CallEndReason, CallKind, CallPhase } from './callTypes';

export interface CallMachineState {
  phase: CallPhase;
  callId: string | null;
  kind: CallKind;
  direction: 'outgoing' | 'incoming' | null;
  connectedAtMs: number | null;
  endReason: CallEndReason | null;
  errorMessage: string | null;
  relayAvailable: boolean;
  relayWarning: string | null;
}

export const INITIAL_CALL_STATE: CallMachineState = {
  phase: 'idle',
  callId: null,
  kind: 'voice',
  direction: null,
  connectedAtMs: null,
  endReason: null,
  errorMessage: null,
  relayAvailable: true,
  relayWarning: null,
};

export type CallMachineAction =
  | { type: 'START_OUTGOING'; callId: string; kind: CallKind }
  | { type: 'RECEIVE_INCOMING'; callId: string; kind: CallKind }
  | { type: 'ACCEPT_INCOMING'; callId: string }
  | { type: 'REMOTE_ACCEPTED'; callId: string }
  | { type: 'CONNECTED'; callId: string; atMs: number }
  | { type: 'SET_ICE_STATUS'; relayAvailable: boolean; relayWarning: string | null }
  | { type: 'END_CALL'; callId: string; reason: CallEndReason; errorMessage?: string | null }
  | { type: 'RESET' };

/**
 * Deterministic state machine for one-to-one voice and video calls.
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
      };
    }

    case 'ACCEPT_INCOMING': {
      if (state.phase !== 'incoming' || state.callId !== action.callId) return state;
      return {
        ...state,
        phase: 'connecting',
        errorMessage: null,
      };
    }

    case 'REMOTE_ACCEPTED': {
      if (state.phase !== 'outgoing' || state.callId !== action.callId) return state;
      return {
        ...state,
        phase: 'connecting',
        errorMessage: null,
      };
    }

    case 'CONNECTED': {
      if (
        state.callId !== action.callId ||
        (state.phase !== 'connecting' && state.phase !== 'connected')
      ) {
        return state;
      }
      return {
        ...state,
        phase: 'connected',
        connectedAtMs: state.connectedAtMs ?? action.atMs,
        errorMessage: null,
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
        errorMessage: action.errorMessage ?? null,
      };
    }

    case 'RESET': {
      return { ...INITIAL_CALL_STATE };
    }
  }
}

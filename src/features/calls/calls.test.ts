import { describe, expect, it, vi } from 'vitest';
import {
  INITIAL_CALL_STATE,
  callStateReducer,
} from './callStateMachine';
import {
  CALL_STALE_INVITE_MS,
  filterUnexpiredCalls,
  formatCallDuration,
  formatElapsedTimer,
  isInviteStale,
  isSignalForCoupleAndPartner,
} from './callTypes';
import { WebRtcCallSession } from './webrtcSession';
import {
  DEFAULT_TURN_TTL_SECONDS,
  hasTurnRelay,
  resolveTurnCredentials,
} from '../../../supabase/functions/_shared/turnCredentials.ts';

class FakeTrack {
  kind: 'audio' | 'video';
  enabled = true;
  stopped = false;
  constructor(kind: 'audio' | 'video') {
    this.kind = kind;
  }
  stop() {
    this.stopped = true;
  }
}

class FakeMediaStream {
  tracks: FakeTrack[];
  constructor(tracks: FakeTrack[] = []) {
    this.tracks = tracks;
  }
  getTracks() {
    return this.tracks;
  }
  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === 'audio');
  }
  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === 'video');
  }
  addTrack(track: FakeTrack) {
    this.tracks.push(track);
  }
  removeTrack(track: FakeTrack) {
    this.tracks = this.tracks.filter((t) => t !== track);
  }
}

class FakePeerConnection {
  config: RTCConfiguration;
  connectionState: RTCPeerConnectionState = 'new';
  onicecandidate: ((ev: { candidate: RTCIceCandidate | null }) => void) | null = null;
  ontrack: ((ev: { track: FakeTrack; streams: FakeMediaStream[] }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  addedTracks: FakeTrack[] = [];
  addedIceCandidates: RTCIceCandidateInit[] = [];
  localDescription: RTCSessionDescriptionInit | null = null;
  remoteDescription: RTCSessionDescriptionInit | null = null;
  closed = false;
  senders: Array<{ track: FakeTrack | null; replaceTrack: ReturnType<typeof vi.fn> }> = [];

  constructor(config: RTCConfiguration) {
    this.config = config;
  }

  addTrack(track: FakeTrack) {
    this.addedTracks.push(track);
    this.senders.push({
      track,
      replaceTrack: vi.fn(async (next: FakeTrack) => {
        const sender = this.senders.find((s) => s.track === track);
        if (sender) sender.track = next;
      }),
    });
  }

  getSenders() {
    return this.senders;
  }

  async createOffer(): Promise<RTCSessionDescriptionInit> {
    return { type: 'offer', sdp: 'v=0-offer' };
  }

  async createAnswer(): Promise<RTCSessionDescriptionInit> {
    return { type: 'answer', sdp: 'v=0-answer' };
  }

  async setLocalDescription(desc: RTCSessionDescriptionInit) {
    this.localDescription = desc;
  }

  async setRemoteDescription(desc: RTCSessionDescriptionInit) {
    this.remoteDescription = desc;
  }

  async addIceCandidate(candidate: RTCIceCandidateInit) {
    this.addedIceCandidates.push(candidate);
  }

  close() {
    this.closed = true;
    this.connectionState = 'closed';
  }
}

describe('Stage 4 call state machine and stale-signal guards', () => {
  it('walks through outgoing -> connecting -> connected -> ended cleanly', () => {
    let s = callStateReducer(INITIAL_CALL_STATE, {
      type: 'START_OUTGOING',
      callId: 'c-1',
      kind: 'video',
    });
    expect(s.phase).toBe('outgoing');
    expect(s.kind).toBe('video');

    // Ignores events for unrelated callId
    s = callStateReducer(s, { type: 'REMOTE_ACCEPTED', callId: 'other-call' });
    expect(s.phase).toBe('outgoing');

    s = callStateReducer(s, { type: 'REMOTE_ACCEPTED', callId: 'c-1' });
    expect(s.phase).toBe('connecting');

    s = callStateReducer(s, { type: 'CONNECTED', callId: 'c-1', atMs: 10_000 });
    expect(s.phase).toBe('connected');
    expect(s.connectedAtMs).toBe(10_000);

    s = callStateReducer(s, { type: 'END_CALL', callId: 'c-1', reason: 'hangup' });
    expect(s.phase).toBe('ended');
    expect(s.endReason).toBe('hangup');

    s = callStateReducer(s, { type: 'RESET' });
    expect(s).toEqual(INITIAL_CALL_STATE);
  });

  it('handles incoming accept, decline, and missed timeout transitions', () => {
    const incoming = callStateReducer(INITIAL_CALL_STATE, {
      type: 'RECEIVE_INCOMING',
      callId: 'in-1',
      kind: 'voice',
    });
    expect(incoming.phase).toBe('incoming');

    const declined = callStateReducer(incoming, {
      type: 'END_CALL',
      callId: 'in-1',
      reason: 'declined',
    });
    expect(declined.phase).toBe('ended');
    expect(declined.endReason).toBe('declined');

    const accepted = callStateReducer(incoming, {
      type: 'ACCEPT_INCOMING',
      callId: 'in-1',
    });
    expect(accepted.phase).toBe('connecting');

    // Cannot accept a second call while already connecting
    const blocked = callStateReducer(accepted, {
      type: 'RECEIVE_INCOMING',
      callId: 'in-2',
      kind: 'video',
    });
    expect(blocked.callId).toBe('in-1');

    const failed = callStateReducer(accepted, {
      type: 'END_CALL',
      callId: 'in-1',
      reason: 'failed',
      errorMessage: 'ICE failed',
    });
    expect(failed.phase).toBe('ended');
    expect(failed.endReason).toBe('failed');
    expect(failed.errorMessage).toBe('ICE failed');
  });

  it('rejects signals from wrong couple, self, or stale invites', () => {
    const now = 1_000_000;
    expect(
      isSignalForCoupleAndPartner(
        { callId: '1', coupleId: 'couple-a', fromUserId: 'partner', sentAt: now },
        'couple-a',
        'me'
      )
    ).toBe(true);
    expect(
      isSignalForCoupleAndPartner(
        { callId: '1', coupleId: 'couple-b', fromUserId: 'partner', sentAt: now },
        'couple-a',
        'me'
      )
    ).toBe(false);
    expect(
      isSignalForCoupleAndPartner(
        { callId: '1', coupleId: 'couple-a', fromUserId: 'me', sentAt: now },
        'couple-a',
        'me'
      )
    ).toBe(false);

    expect(
      isInviteStale(
        {
          callId: '1',
          coupleId: 'couple-a',
          fromUserId: 'partner',
          kind: 'voice',
          sentAt: now - CALL_STALE_INVITE_MS - 1,
          expiresAtMs: now + 60_000,
        },
        now
      )
    ).toBe(true);

    expect(
      isInviteStale(
        {
          callId: '2',
          coupleId: 'couple-a',
          fromUserId: 'partner',
          kind: 'video',
          sentAt: now - 2_000,
          expiresAtMs: now - 1,
        },
        now
      )
    ).toBe(true);

    expect(
      isInviteStale(
        {
          callId: '3',
          coupleId: 'couple-a',
          fromUserId: 'partner',
          kind: 'video',
          sentAt: now - 2_000,
          expiresAtMs: now + 60_000,
        },
        now
      )
    ).toBe(false);
  });

  it('filters expired call logs and formats durations and elapsed timers', () => {
    const now = Date.parse('2026-12-27T12:00:00.000Z');
    const kept = filterUnexpiredCalls(
      [
        { id: 'live', expires_at: '2026-12-27T12:01:00.000Z' },
        { id: 'exact', expires_at: '2026-12-27T12:00:00.000Z' },
        { id: 'old', expires_at: '2026-12-27T11:59:00.000Z' },
      ],
      now
    );
    expect(kept.map((c) => c.id)).toEqual(['live']);
    expect(formatCallDuration('2026-12-27T10:00:05Z', '2026-12-27T10:01:10Z')).toBe('1m 05s');
    expect(formatCallDuration(null, '2026-12-27T10:01:10Z')).toBeNull();
    expect(formatElapsedTimer(75)).toBe('01:15');
  });
});

describe('WebRtcCallSession lifecycle', () => {
  it('buffers early ICE candidates until remote description is set, toggles mute/camera, switches camera, and tears down all tracks', async () => {
    const holder: { pc: FakePeerConnection | null } = { pc: null };
    const frontAudio = new FakeTrack('audio');
    const frontVideo = new FakeTrack('video');
    const backVideo = new FakeTrack('video');

    const getUserMedia = vi.fn(async (constraints: MediaStreamConstraints) => {
      if (constraints.audio === false) {
        return new FakeMediaStream([backVideo]) as unknown as MediaStream;
      }
      return new FakeMediaStream([frontAudio, frontVideo]) as unknown as MediaStream;
    });

    const onIceCandidate = vi.fn();
    const onRemoteStream = vi.fn();
    const onConnectionStateChange = vi.fn();

    const session = new WebRtcCallSession(
      'video',
      [{ urls: 'stun:stun.l.google.com:19302' }],
      { onIceCandidate, onRemoteStream, onConnectionStateChange },
      {
        createPeerConnection: (cfg) => {
          const instance = new FakePeerConnection(cfg);
          holder.pc = instance;
          return instance as unknown as RTCPeerConnection;
        },
        getUserMedia,
      }
    );

    const pc = holder.pc!;
    await session.startLocalMedia('user');
    expect(pc.addedTracks).toHaveLength(2);

    // Early ICE candidate arrives before remote description
    await session.addRemoteIceCandidate({ candidate: 'cand-early', sdpMid: '0', sdpMLineIndex: 0 });
    expect(pc.addedIceCandidates).toHaveLength(0);

    // Offer creates answer and flushes buffered ICE candidate
    const answer = await session.handleOfferAndCreateAnswer({ type: 'offer', sdp: 'v=0-in' });
    expect(answer.type).toBe('answer');
    expect(pc.addedIceCandidates).toHaveLength(1);
    expect(pc.addedIceCandidates[0].candidate).toBe('cand-early');

    // Outgoing ICE trickle
    pc.onicecandidate?.({
      candidate: {
        toJSON: () => ({ candidate: 'cand-out', sdpMid: '0', sdpMLineIndex: 0 }),
      } as RTCIceCandidate,
    });
    expect(onIceCandidate).toHaveBeenCalledWith({
      candidate: 'cand-out',
      sdpMid: '0',
      sdpMLineIndex: 0,
    });

    // Mute mic and toggle camera off
    session.setMuted(true);
    expect(frontAudio.enabled).toBe(false);
    session.setCameraEnabled(false);
    expect(frontVideo.enabled).toBe(false);

    // Switch front -> back camera replaces sender track, preserves disabled state, stops old track
    const nextFacing = await session.switchCamera();
    expect(nextFacing).toBe('environment');
    expect(frontVideo.stopped).toBe(true);
    expect(backVideo.enabled).toBe(false);
    expect(pc.senders.find((s) => s.track === backVideo)).toBeTruthy();

    // Remote stream forwarding and connection state callback
    const remoteStream = new FakeMediaStream([new FakeTrack('audio')]);
    pc.ontrack?.({ track: remoteStream.tracks[0], streams: [remoteStream] });
    expect(onRemoteStream).toHaveBeenCalledWith(remoteStream);
    pc.connectionState = 'connected';
    pc.onconnectionstatechange?.();
    expect(onConnectionStateChange).toHaveBeenCalledWith('connected');

    // Teardown stops every track and closes peer connection
    session.close();
    expect(session.isClosed()).toBe(true);
    expect(frontAudio.stopped).toBe(true);
    expect(backVideo.stopped).toBe(true);
    expect(remoteStream.tracks[0].stopped).toBe(true);
    expect(pc.closed).toBe(true);
  });
});

describe('Static TURN provider resolution', () => {
  it('returns STUN first followed by sanitized static TURN relay for static, expressturn, and auto-detect', async () => {
    const res = await resolveTurnCredentials({
      provider: 'static',
      staticUrls: ' turn:free.expressturn.com:3478?transport=udp , , turns:free.expressturn.com:5349?transport=tcp ',
      staticUsername: ' user-1 ',
      staticCredential: ' pass-2 ',
    });
    expect(res.provider).toBe('static');
    expect(res.relayAvailable).toBe(true);
    expect(res.ttlSeconds).toBe(DEFAULT_TURN_TTL_SECONDS);
    expect(res.warning).toBeNull();
    expect(res.iceServers).toHaveLength(2);
    expect(hasTurnRelay([res.iceServers[0]])).toBe(false);
    expect(hasTurnRelay([res.iceServers[1]])).toBe(true);
    expect(res.iceServers[1]).toEqual({
      urls: [
        'turn:free.expressturn.com:3478?transport=udp',
        'turns:free.expressturn.com:5349?transport=tcp',
      ],
      username: 'user-1',
      credential: 'pass-2',
    });

    const aliasRes = await resolveTurnCredentials({
      provider: 'expressturn',
      staticUrls: 'turn:relay.example.com:3478',
      staticUsername: 'u',
      staticCredential: 'p',
    });
    expect(aliasRes.provider).toBe('static');
    expect(aliasRes.relayAvailable).toBe(true);

    const autoRes = await resolveTurnCredentials({
      staticUrls: 'turns:relay.example.com:5349',
      staticUsername: 'u',
      staticCredential: 'p',
    });
    expect(autoRes.provider).toBe('static');
    expect(autoRes.relayAvailable).toBe(true);
  });

  it('falls back to STUN when static credentials or URLs are missing', async () => {
    const missingCred = await resolveTurnCredentials({
      provider: 'static',
      staticUrls: 'turn:relay.example.com:3478',
      staticUsername: 'u',
    });
    expect(missingCred.provider).toBe('stun_fallback');
    expect(missingCred.relayAvailable).toBe(false);
    expect(missingCred.warning).toBeTruthy();

    const emptyUrls = await resolveTurnCredentials({
      provider: 'static',
      staticUrls: ' , , ',
      staticUsername: 'u',
      staticCredential: 'p',
    });
    expect(emptyUrls.provider).toBe('stun_fallback');
    expect(emptyUrls.relayAvailable).toBe(false);
  });

  it('rejects invalid or STUN-only URLs and falls back to STUN', async () => {
    const invalid = await resolveTurnCredentials({
      provider: 'static',
      staticUrls: 'https://evil.example.com,javascript:alert(1)',
      staticUsername: 'u',
      staticCredential: 'p',
    });
    expect(invalid.provider).toBe('stun_fallback');
    expect(invalid.relayAvailable).toBe(false);
    expect(invalid.warning).toBeTruthy();

    const stunOnly = await resolveTurnCredentials({
      provider: 'static',
      staticUrls: 'stun:stun.example.com:3478',
      staticUsername: 'u',
      staticCredential: 'p',
    });
    expect(stunOnly.provider).toBe('stun_fallback');
    expect(stunOnly.relayAvailable).toBe(false);
  });
});


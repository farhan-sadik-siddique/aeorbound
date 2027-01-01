import { describe, expect, it, vi } from 'vitest';
import {
  INITIAL_CALL_STATE,
  callStateReducer,
} from './callStateMachine';
import {
  CALL_STALE_INVITE_MS,
  canScreenShare,
  classifyMediaError,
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
import { buildRtcIceConfig } from '../../../supabase/functions/rtc-ice-config/iceConfig.ts';

class FakeTrack {
  kind: 'audio' | 'video';
  enabled = true;
  stopped = false;
  onended: (() => void) | null = null;
  deviceId?: string;
  constructor(kind: 'audio' | 'video', deviceId?: string) {
    this.kind = kind;
    this.deviceId = deviceId;
  }
  getSettings() {
    return this.deviceId ? { deviceId: this.deviceId } : {};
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

  restartIce = vi.fn();

  constructor(config: RTCConfiguration) {
    this.config = config;
  }

  addTrack(track: FakeTrack) {
    this.addedTracks.push(track);
    const sender = {
      track: track as FakeTrack | null,
      replaceTrack: vi.fn(async (next: FakeTrack | null) => {
        sender.track = next;
      }),
    };
    this.senders.push(sender);
    return sender;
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

describe('v3.3 Co-Play screen share, ICE reconnect, and rtc-ice-config', () => {
  it('handles reconnecting recovery, remote media state, and inline errors', () => {
    let s = callStateReducer(INITIAL_CALL_STATE, {
      type: 'START_OUTGOING',
      callId: 'cp-1',
      kind: 'video',
    });
    s = callStateReducer(s, { type: 'REMOTE_ACCEPTED', callId: 'cp-1' });
    s = callStateReducer(s, { type: 'CONNECTED', callId: 'cp-1', atMs: 1_000 });
    expect(s.phase).toBe('connected');

    s = callStateReducer(s, {
      type: 'SET_REMOTE_MEDIA_STATE',
      callId: 'cp-1',
      mediaState: { muted: true, cameraOff: false, screenSharing: true },
    });
    expect(s.remoteMediaState).toEqual({ muted: true, cameraOff: false, screenSharing: true });

    s = callStateReducer(s, { type: 'RECONNECTING', callId: 'cp-1' });
    expect(s.phase).toBe('reconnecting');
    expect(s.errorCode).toBe('ice_disconnected');

    s = callStateReducer(s, { type: 'CONNECTED', callId: 'cp-1', atMs: 9_000 });
    expect(s.phase).toBe('connected');
    expect(s.connectedAtMs).toBe(1_000);
    expect(s.errorCode).toBeNull();

    s = callStateReducer(s, {
      type: 'SET_ERROR',
      callId: 'cp-1',
      errorCode: 'screen_share_unavailable',
    });
    expect(s.phase).toBe('connected');
    expect(s.errorCode).toBe('screen_share_unavailable');
  });

  it('detects screen-share capability and classifies permission errors', () => {
    expect(canScreenShare(undefined)).toBe(false);
    expect(canScreenShare({})).toBe(false);
    expect(canScreenShare({ getDisplayMedia: () => Promise.resolve({}) })).toBe(true);
    expect(classifyMediaError({ name: 'NotAllowedError' })).toBe('permission_denied');
    expect(classifyMediaError({ name: 'PermissionDeniedError' })).toBe('permission_denied');
    expect(classifyMediaError(new Error('Permission denied by system'))).toBe('permission_denied');
    expect(classifyMediaError(new Error('unknown'))).toBe('call_failed');
  });

  it('swaps camera to screen via replaceTrack, reverts on track.onended, supports ICE restart, and stops screen tracks on close', async () => {
    const holder: { pc: FakePeerConnection | null } = { pc: null };
    const camAudio = new FakeTrack('audio');
    const camVideo = new FakeTrack('video', 'cam-1');
    const screenVideo = new FakeTrack('video', 'screen-1');
    const onScreenShareEnded = vi.fn();

    const session = new WebRtcCallSession(
      'video',
      [{ urls: 'stun:stun.l.google.com:19302' }],
      {
        onIceCandidate: vi.fn(),
        onRemoteStream: vi.fn(),
        onConnectionStateChange: vi.fn(),
        onScreenShareEnded,
      },
      {
        createPeerConnection: (cfg) => {
          const instance = new FakePeerConnection(cfg);
          holder.pc = instance;
          return instance as unknown as RTCPeerConnection;
        },
        getUserMedia: vi.fn(async () => new FakeMediaStream([camAudio, camVideo]) as unknown as MediaStream),
        getDisplayMedia: vi.fn(async () => new FakeMediaStream([screenVideo]) as unknown as MediaStream),
      }
    );

    await session.startLocalMedia('user');
    session.setCameraEnabled(false);
    expect(camVideo.enabled).toBe(false);

    await session.startScreenShare();
    expect(session.isScreenSharing()).toBe(true);
    expect(holder.pc!.senders.find((s) => s.track === screenVideo)).toBeTruthy();

    // Simulate user stopping share via browser chrome
    screenVideo.onended?.();
    await vi.waitFor(() => {
      expect(onScreenShareEnded).toHaveBeenCalledTimes(1);
    });
    expect(session.isScreenSharing()).toBe(false);
    expect(screenVideo.stopped).toBe(true);
    expect(camVideo.enabled).toBe(false);
    expect(holder.pc!.senders.find((s) => s.track === camVideo)).toBeTruthy();

    const restartOffer = await session.restartIce();
    expect(holder.pc!.restartIce).toHaveBeenCalledTimes(1);
    expect(restartOffer?.type).toBe('offer');

    // Start sharing again then close session directly
    const screenVideo2 = new FakeTrack('video', 'screen-2');
    const session2 = new WebRtcCallSession(
      'voice',
      [{ urls: 'stun:stun.l.google.com:19302' }],
      {
        onIceCandidate: vi.fn(),
        onRemoteStream: vi.fn(),
        onConnectionStateChange: vi.fn(),
        onNegotiationOffer: vi.fn(),
      },
      {
        createPeerConnection: (cfg) => new FakePeerConnection(cfg) as unknown as RTCPeerConnection,
        getUserMedia: vi.fn(async () => new FakeMediaStream([new FakeTrack('audio')]) as unknown as MediaStream),
        getDisplayMedia: vi.fn(async () => new FakeMediaStream([screenVideo2]) as unknown as MediaStream),
      }
    );
    await session2.startLocalMedia();
    await session2.startScreenShare();
    session2.close();
    expect(screenVideo2.stopped).toBe(true);
  });

  it('builds STUN-only and STUN+TURN ICE configs safely via buildRtcIceConfig', () => {
    const stunOnly = buildRtcIceConfig({});
    expect(stunOnly.provider).toBe('stun');
    expect(stunOnly.relayAvailable).toBe(false);
    expect(hasTurnRelay(stunOnly.iceServers)).toBe(false);

    const withTurn = buildRtcIceConfig({
      turnUrls: 'turn:relay.example.com:3478, turns:relay.example.com:5349',
      turnUsername: 'u1',
      turnCredential: 'p1',
    });
    expect(withTurn.provider).toBe('stun_turn');
    expect(withTurn.relayAvailable).toBe(true);
    expect(withTurn.iceServers).toHaveLength(2);
    expect(hasTurnRelay([withTurn.iceServers[1]])).toBe(true);

    const incomplete = buildRtcIceConfig({
      turnUrls: 'turn:relay.example.com:3478',
      turnUsername: 'u1',
    });
    expect(incomplete.provider).toBe('stun');
    expect(incomplete.relayAvailable).toBe(false);
    expect(JSON.stringify(incomplete)).not.toContain('u1');
  });
});

describe('v3.4 screen share tab audio mixing and cleanup', () => {
  it('mixes mic and display audio with isolated gain mutes, restores raw mic on stop, and closes AudioContext', async () => {
    const holder: { pc: FakePeerConnection | null } = { pc: null };
    const micTrack = new FakeTrack('audio', 'mic-1');
    const camVideo = new FakeTrack('video', 'cam-1');
    const screenVideo = new FakeTrack('video', 'screen-v');
    const screenAudio = new FakeTrack('audio', 'screen-a');
    const mixedTrack = new FakeTrack('audio', 'mixed-a');

    const gains: Array<{ gain: { value: number }; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }> = [];
    const sources: Array<{ connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }> = [];
    const closeAudioCtx = vi.fn(async () => {});

    const getDisplayMedia = vi.fn(async () =>
      new FakeMediaStream([screenVideo, screenAudio]) as unknown as MediaStream
    );

    const session = new WebRtcCallSession(
      'video',
      [{ urls: 'stun:stun.l.google.com:19302' }],
      {
        onIceCandidate: vi.fn(),
        onRemoteStream: vi.fn(),
        onConnectionStateChange: vi.fn(),
      },
      {
        createPeerConnection: (cfg) => {
          const instance = new FakePeerConnection(cfg);
          holder.pc = instance;
          return instance as unknown as RTCPeerConnection;
        },
        getUserMedia: vi.fn(async () => new FakeMediaStream([micTrack, camVideo]) as unknown as MediaStream),
        getDisplayMedia,
        createMediaStream: (tracks) => new FakeMediaStream(tracks as unknown as FakeTrack[]) as unknown as MediaStream,
        createAudioContext: () => ({
          state: 'running',
          createMediaStreamSource: () => {
            const node = { connect: vi.fn(), disconnect: vi.fn() };
            sources.push(node);
            return node;
          },
          createGain: () => {
            const g = { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() };
            gains.push(g);
            return g;
          },
          createMediaStreamDestination: () => ({
            stream: new FakeMediaStream([mixedTrack]) as unknown as MediaStream,
          }),
          close: closeAudioCtx,
        }),
      }
    );

    await session.startLocalMedia('user');
    await session.startScreenShare();

    expect(getDisplayMedia).toHaveBeenCalledWith({
      video: true,
      audio: true,
      systemAudio: 'include',
    });
    expect(session.hasScreenAudio()).toBe(true);
    expect(holder.pc!.senders.find((s) => s.track === mixedTrack)).toBeTruthy();

    // Muting mic silences only micGain, keeping shared tab audio audible.
    session.setMuted(true);
    expect(gains[0].gain.value).toBe(0);
    expect(gains[1].gain.value).toBe(1);

    // Muting shared audio silences only screenGain.
    session.setScreenAudioMuted(true);
    expect(gains[1].gain.value).toBe(0);
    expect(session.isScreenAudioMuted()).toBe(true);

    // Stopping screen share restores raw mic (preserving mic muted state),
    // stops display tracks, disconnects nodes, and closes AudioContext.
    await session.stopScreenShare();
    expect(session.hasScreenAudio()).toBe(false);
    expect(screenVideo.stopped).toBe(true);
    expect(screenAudio.stopped).toBe(true);
    expect(micTrack.enabled).toBe(false);
    expect(holder.pc!.senders.find((s) => s.track === micTrack)).toBeTruthy();
    expect(closeAudioCtx).toHaveBeenCalledTimes(1);
    for (const n of [...sources, ...gains]) {
      expect(n.disconnect).toHaveBeenCalledTimes(1);
    }
  });

  it('falls back to video-only getDisplayMedia when audio constraint fails and does not retry NotAllowedError', async () => {
    const screenVideo = new FakeTrack('video', 'screen-only');
    const getDisplayMedia = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('audio unsupported'), { name: 'TypeError' }))
      .mockResolvedValueOnce(new FakeMediaStream([screenVideo]) as unknown as MediaStream);

    const session = new WebRtcCallSession(
      'video',
      [{ urls: 'stun:stun.l.google.com:19302' }],
      { onIceCandidate: vi.fn(), onRemoteStream: vi.fn(), onConnectionStateChange: vi.fn() },
      {
        createPeerConnection: (cfg) => new FakePeerConnection(cfg) as unknown as RTCPeerConnection,
        getUserMedia: vi.fn(async () => new FakeMediaStream([new FakeTrack('audio'), new FakeTrack('video')]) as unknown as MediaStream),
        getDisplayMedia,
      }
    );

    await session.startLocalMedia('user');
    const stream = await session.startScreenShare();
    expect(stream).toBeTruthy();
    expect(getDisplayMedia).toHaveBeenCalledTimes(2);
    expect(getDisplayMedia).toHaveBeenNthCalledWith(2, { video: true, audio: false });
    expect(session.hasScreenAudio()).toBe(false);

    const deniedDisplay = vi.fn().mockRejectedValueOnce(
      Object.assign(new Error('denied'), { name: 'NotAllowedError' })
    );
    const session2 = new WebRtcCallSession(
      'video',
      [{ urls: 'stun:stun.l.google.com:19302' }],
      { onIceCandidate: vi.fn(), onRemoteStream: vi.fn(), onConnectionStateChange: vi.fn() },
      {
        createPeerConnection: (cfg) => new FakePeerConnection(cfg) as unknown as RTCPeerConnection,
        getUserMedia: vi.fn(async () => new FakeMediaStream([new FakeTrack('audio'), new FakeTrack('video')]) as unknown as MediaStream),
        getDisplayMedia: deniedDisplay,
      }
    );
    await session2.startLocalMedia('user');
    await expect(session2.startScreenShare()).rejects.toThrow('denied');
    expect(deniedDisplay).toHaveBeenCalledTimes(1);
  });

  it('closes AudioContext synchronously on session.close() while sharing tab audio', async () => {
    const closeAudioCtx = vi.fn(async () => {});
    const screenAudio = new FakeTrack('audio', 'screen-a');
    const screenVideo = new FakeTrack('video', 'screen-v');
    const mixedTrack = new FakeTrack('audio', 'mixed-a');

    const session = new WebRtcCallSession(
      'video',
      [{ urls: 'stun:stun.l.google.com:19302' }],
      { onIceCandidate: vi.fn(), onRemoteStream: vi.fn(), onConnectionStateChange: vi.fn() },
      {
        createPeerConnection: (cfg) => new FakePeerConnection(cfg) as unknown as RTCPeerConnection,
        getUserMedia: vi.fn(async () => new FakeMediaStream([new FakeTrack('audio'), new FakeTrack('video')]) as unknown as MediaStream),
        getDisplayMedia: vi.fn(async () => new FakeMediaStream([screenVideo, screenAudio]) as unknown as MediaStream),
        createMediaStream: (tracks) => new FakeMediaStream(tracks as unknown as FakeTrack[]) as unknown as MediaStream,
        createAudioContext: () => ({
          state: 'running',
          createMediaStreamSource: () => ({ connect: vi.fn(), disconnect: vi.fn() }),
          createGain: () => ({ gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() }),
          createMediaStreamDestination: () => ({
            stream: new FakeMediaStream([mixedTrack]) as unknown as MediaStream,
          }),
          close: closeAudioCtx,
        }),
      }
    );
    await session.startLocalMedia('user');
    await session.startScreenShare();
    session.close();
    expect(closeAudioCtx).toHaveBeenCalledTimes(1);
    expect(screenAudio.stopped).toBe(true);
    expect(screenVideo.stopped).toBe(true);
  });

  it('guards private calls channel with subscribePrivateChannel and waits for SUBSCRIBED before sending call_invite', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(path.resolve(__dirname, 'useCoupleCalls.ts'), 'utf8');
    expect(src).toContain('subscribePrivateChannel');
    expect(src).toContain('private: true');
    expect(src).toContain('isSubscribed()');
    expect(src).toContain('waitUntilSubscribed(');
  });
});




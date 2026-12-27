import type { CallKind, CameraFacingMode } from './callTypes';

export interface WebRtcSessionCallbacks {
  onIceCandidate: (candidate: RTCIceCandidateInit) => void;
  onRemoteStream: (stream: MediaStream) => void;
  onConnectionStateChange: (state: RTCPeerConnectionState) => void;
}

export interface WebRtcSessionDeps {
  createPeerConnection?: (config: RTCConfiguration) => RTCPeerConnection;
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
}

/**
 * Encapsulates a single 1-to-1 WebRTC peer connection lifecycle:
 * media acquisition, ICE trickle + queued early candidates, SDP offer/answer,
 * mic mute/unmute, camera toggle, front/back camera switching, and complete
 * media track + peer connection teardown.
 *
 * Loaded dynamically from useCoupleCalls so WebRTC logic stays out of the
 * initial entry bundle.
 */
export class WebRtcCallSession {
  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private remoteStream: MediaStream | null = null;
  private pendingRemoteCandidates: RTCIceCandidateInit[] = [];
  private remoteDescriptionSet = false;
  private closed = false;
  private currentFacingMode: CameraFacingMode = 'user';
  private readonly kind: CallKind;
  private readonly callbacks: WebRtcSessionCallbacks;
  private readonly createPeerConnection: (config: RTCConfiguration) => RTCPeerConnection;
  private readonly getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>;

  constructor(
    kind: CallKind,
    iceServers: RTCIceServer[],
    callbacks: WebRtcSessionCallbacks,
    deps: WebRtcSessionDeps = {}
  ) {
    this.kind = kind;
    this.callbacks = callbacks;
    this.createPeerConnection =
      deps.createPeerConnection ?? ((config) => new RTCPeerConnection(config));
    this.getUserMedia =
      deps.getUserMedia ??
      ((constraints) => {
        if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
          return Promise.reject(new Error('Camera and microphone access is not supported in this browser.'));
        }
        return navigator.mediaDevices.getUserMedia(constraints);
      });

    const pc = this.createPeerConnection({ iceServers });
    this.pc = pc;

    pc.onicecandidate = (event) => {
      if (this.closed || !event.candidate) return;
      const init =
        typeof event.candidate.toJSON === 'function'
          ? event.candidate.toJSON()
          : {
              candidate: event.candidate.candidate,
              sdpMid: event.candidate.sdpMid,
              sdpMLineIndex: event.candidate.sdpMLineIndex,
            };
      this.callbacks.onIceCandidate(init);
    };

    pc.ontrack = (event) => {
      if (this.closed) return;
      const stream = event.streams?.[0];
      if (stream) {
        this.remoteStream = stream;
        this.callbacks.onRemoteStream(stream);
        return;
      }
      if (typeof MediaStream !== 'undefined') {
        if (!this.remoteStream) {
          this.remoteStream = new MediaStream();
        }
        this.remoteStream.addTrack(event.track);
        this.callbacks.onRemoteStream(this.remoteStream);
      }
    };

    pc.onconnectionstatechange = () => {
      if (this.closed || !this.pc) return;
      this.callbacks.onConnectionStateChange(this.pc.connectionState);
    };
  }

  getLocalStream(): MediaStream | null {
    return this.localStream;
  }

  getRemoteStream(): MediaStream | null {
    return this.remoteStream;
  }

  getFacingMode(): CameraFacingMode {
    return this.currentFacingMode;
  }

  isClosed(): boolean {
    return this.closed;
  }

  async startLocalMedia(facingMode: CameraFacingMode = 'user'): Promise<MediaStream> {
    if (this.closed || !this.pc) {
      throw new Error('Call session is already closed.');
    }
    this.currentFacingMode = facingMode;
    const constraints: MediaStreamConstraints =
      this.kind === 'video'
        ? {
            audio: true,
            video: { facingMode: { ideal: facingMode } },
          }
        : {
            audio: true,
            video: false,
          };

    const stream = await this.getUserMedia(constraints);
    if (this.closed || !this.pc) {
      for (const track of stream.getTracks()) track.stop();
      throw new Error('Call ended while waiting for media permission.');
    }

    this.localStream = stream;
    for (const track of stream.getTracks()) {
      this.pc.addTrack(track, stream);
    }
    return stream;
  }

  async createOffer(): Promise<RTCSessionDescriptionInit> {
    if (this.closed || !this.pc) throw new Error('Call session is closed.');
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    return offer;
  }

  async handleOfferAndCreateAnswer(
    offer: RTCSessionDescriptionInit
  ): Promise<RTCSessionDescriptionInit> {
    if (this.closed || !this.pc) throw new Error('Call session is closed.');
    await this.pc.setRemoteDescription(offer);
    this.remoteDescriptionSet = true;
    await this.flushPendingIceCandidates();
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    return answer;
  }

  async handleAnswer(answer: RTCSessionDescriptionInit): Promise<void> {
    if (this.closed || !this.pc) return;
    await this.pc.setRemoteDescription(answer);
    this.remoteDescriptionSet = true;
    await this.flushPendingIceCandidates();
  }

  async addRemoteIceCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    if (this.closed || !this.pc) return;
    if (!this.remoteDescriptionSet) {
      this.pendingRemoteCandidates.push(candidate);
      return;
    }
    try {
      await this.pc.addIceCandidate(candidate);
    } catch {
      // Ignore stale or late candidates during disconnect races.
    }
  }

  private async flushPendingIceCandidates(): Promise<void> {
    if (this.closed || !this.pc || this.pendingRemoteCandidates.length === 0) return;
    const queued = this.pendingRemoteCandidates.splice(0, this.pendingRemoteCandidates.length);
    for (const candidate of queued) {
      try {
        await this.pc.addIceCandidate(candidate);
      } catch {
        // Ignore individual invalid candidates.
      }
    }
  }

  setMuted(muted: boolean): void {
    if (!this.localStream) return;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = !muted;
    }
  }

  setCameraEnabled(enabled: boolean): void {
    if (!this.localStream) return;
    for (const track of this.localStream.getVideoTracks()) {
      track.enabled = enabled;
    }
  }

  async switchCamera(): Promise<CameraFacingMode | null> {
    if (this.closed || !this.pc || this.kind !== 'video' || !this.localStream) {
      return null;
    }
    const nextFacing: CameraFacingMode = this.currentFacingMode === 'user' ? 'environment' : 'user';
    const newVideoStream = await this.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: nextFacing } },
    });
    const nextVideoTrack = newVideoStream.getVideoTracks()[0];
    if (!nextVideoTrack) {
      for (const t of newVideoStream.getTracks()) t.stop();
      return null;
    }

    if (this.closed || !this.pc || !this.localStream) {
      nextVideoTrack.stop();
      return null;
    }

    const oldVideoTracks = this.localStream.getVideoTracks();
    const sender = this.pc.getSenders().find((s) => s.track?.kind === 'video');
    if (sender && typeof sender.replaceTrack === 'function') {
      await sender.replaceTrack(nextVideoTrack);
    }

    const wasEnabled = oldVideoTracks[0]?.enabled ?? true;
    nextVideoTrack.enabled = wasEnabled;

    for (const oldTrack of oldVideoTracks) {
      oldTrack.stop();
      if (typeof this.localStream.removeTrack === 'function') {
        this.localStream.removeTrack(oldTrack);
      }
    }
    if (typeof this.localStream.addTrack === 'function') {
      this.localStream.addTrack(nextVideoTrack);
    }

    this.currentFacingMode = nextFacing;
    return nextFacing;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.pendingRemoteCandidates = [];

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }

    if (this.remoteStream) {
      for (const track of this.remoteStream.getTracks()) {
        track.stop();
      }
      this.remoteStream = null;
    }

    if (this.pc) {
      this.pc.onicecandidate = null;
      this.pc.ontrack = null;
      this.pc.onconnectionstatechange = null;
      try {
        this.pc.close();
      } catch {
        // Ignore already-closed peer connection errors.
      }
      this.pc = null;
    }
  }
}

import { canScreenShare, type CallKind, type CameraFacingMode } from './callTypes';

export { canScreenShare };

export interface WebRtcSessionCallbacks {
  onIceCandidate: (candidate: RTCIceCandidateInit) => void;
  onRemoteStream: (stream: MediaStream) => void;
  onConnectionStateChange: (state: RTCPeerConnectionState) => void;
  onScreenShareEnded?: () => void;
  onNegotiationOffer?: (offer: RTCSessionDescriptionInit) => void;
}

export interface WebRtcSessionDeps {
  createPeerConnection?: (config: RTCConfiguration) => RTCPeerConnection;
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  getDisplayMedia?: (constraints: DisplayMediaStreamOptions) => Promise<MediaStream>;
  enumerateDevices?: () => Promise<MediaDeviceInfo[]>;
}

/**
 * Queries whether more than one video input device is available so the UI
 * can show or hide the Flip Camera control cleanly.
 */
export async function hasMultipleVideoInputs(
  enumerateFn?: () => Promise<MediaDeviceInfo[]>
): Promise<boolean> {
  const fn =
    enumerateFn ??
    (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices
      ? () => navigator.mediaDevices.enumerateDevices()
      : null);
  if (!fn) return false;
  try {
    const devices = await fn();
    return devices.filter((d) => d.kind === 'videoinput').length > 1;
  } catch {
    return false;
  }
}

/**
 * Encapsulates a single 1-to-1 WebRTC peer connection lifecycle:
 * media acquisition, ICE trickle + queued early candidates, SDP offer/answer,
 * ICE restart, mic mute/unmute, camera toggle, camera flipping, screen share
 * via replaceTrack (preserving active call), and complete track teardown.
 *
 * Loaded dynamically from useCoupleCalls so WebRTC logic stays out of the
 * initial entry bundle.
 */
export class WebRtcCallSession {
  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private cameraTrackBackup: MediaStreamTrack | null = null;
  private cameraTrackWasEnabled = true;
  private screenStream: MediaStream | null = null;
  private remoteStream: MediaStream | null = null;
  private videoSender: RTCRtpSender | null = null;
  private pendingRemoteCandidates: RTCIceCandidateInit[] = [];
  private remoteDescriptionSet = false;
  private closed = false;
  private currentFacingMode: CameraFacingMode = 'user';
  private currentVideoDeviceId: string | null = null;
  private readonly kind: CallKind;
  private readonly callbacks: WebRtcSessionCallbacks;
  private readonly createPeerConnection: (config: RTCConfiguration) => RTCPeerConnection;
  private readonly getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  private readonly getDisplayMedia: (constraints: DisplayMediaStreamOptions) => Promise<MediaStream>;
  private readonly enumerateDevices: (() => Promise<MediaDeviceInfo[]>) | null;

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
          return Promise.reject(
            new Error('Camera and microphone access is not supported in this browser.')
          );
        }
        return navigator.mediaDevices.getUserMedia(constraints);
      });
    this.getDisplayMedia =
      deps.getDisplayMedia ??
      ((constraints) => {
        if (!canScreenShare()) {
          return Promise.reject(
            new Error('Screen sharing is not supported in this browser.')
          );
        }
        return navigator.mediaDevices.getDisplayMedia(constraints);
      });
    this.enumerateDevices =
      deps.enumerateDevices ??
      (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices
        ? () => navigator.mediaDevices.enumerateDevices()
        : null);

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

  isScreenSharing(): boolean {
    return this.screenStream !== null;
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
      const sender = this.pc.addTrack(track, stream);
      if (track.kind === 'video' && sender) {
        this.videoSender = sender;
        this.currentVideoDeviceId = track.getSettings?.().deviceId ?? null;
      }
    }
    return stream;
  }

  async createOffer(options?: RTCOfferOptions): Promise<RTCSessionDescriptionInit> {
    if (this.closed || !this.pc) throw new Error('Call session is closed.');
    const offer = await this.pc.createOffer(options);
    await this.pc.setLocalDescription(offer);
    return offer;
  }

  async restartIce(): Promise<RTCSessionDescriptionInit | null> {
    if (this.closed || !this.pc) return null;
    if (typeof this.pc.restartIce === 'function') {
      this.pc.restartIce();
    }
    return this.createOffer({ iceRestart: true });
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

  private findVideoSender(): RTCRtpSender | null {
    if (!this.pc) return null;
    if (this.videoSender) return this.videoSender;
    const found = this.pc.getSenders().find((s) => s.track?.kind === 'video') ?? null;
    if (found) this.videoSender = found;
    return found;
  }

  setMuted(muted: boolean): void {
    if (!this.localStream) return;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = !muted;
    }
  }

  setCameraEnabled(enabled: boolean): void {
    if (this.screenStream && this.cameraTrackBackup) {
      this.cameraTrackWasEnabled = enabled;
      this.cameraTrackBackup.enabled = enabled;
      return;
    }
    if (!this.localStream) return;
    for (const track of this.localStream.getVideoTracks()) {
      track.enabled = enabled;
    }
  }

  async startScreenShare(): Promise<MediaStream | null> {
    if (this.closed || !this.pc || this.screenStream) {
      return this.screenStream;
    }
    const displayStream = await this.getDisplayMedia({ video: true, audio: false });
    const screenTrack = displayStream.getVideoTracks()[0];
    if (!screenTrack) {
      for (const track of displayStream.getTracks()) track.stop();
      return null;
    }
    if (this.closed || !this.pc) {
      for (const track of displayStream.getTracks()) track.stop();
      return null;
    }

    const existingVideoTrack = this.localStream?.getVideoTracks()[0] ?? null;
    if (existingVideoTrack) {
      this.cameraTrackBackup = existingVideoTrack;
      this.cameraTrackWasEnabled = existingVideoTrack.enabled;
    }

    const sender = this.findVideoSender();
    if (sender && typeof sender.replaceTrack === 'function') {
      await sender.replaceTrack(screenTrack);
    } else {
      const addedSender = this.pc.addTrack(screenTrack, displayStream);
      if (addedSender) this.videoSender = addedSender;
      if (this.callbacks.onNegotiationOffer) {
        const offer = await this.createOffer();
        this.callbacks.onNegotiationOffer(offer);
      }
    }

    this.screenStream = displayStream;
    screenTrack.onended = () => {
      if (this.closed) return;
      void this.stopScreenShare().then(() => {
        this.callbacks.onScreenShareEnded?.();
      });
    };

    return displayStream;
  }

  async stopScreenShare(): Promise<void> {
    if (!this.screenStream) return;
    const oldScreenStream = this.screenStream;
    this.screenStream = null;

    for (const track of oldScreenStream.getTracks()) {
      track.onended = null;
      track.stop();
    }

    if (this.closed || !this.pc) {
      this.cameraTrackBackup = null;
      return;
    }

    const sender = this.findVideoSender();
    const restoreTrack = this.cameraTrackBackup;
    this.cameraTrackBackup = null;

    if (sender && typeof sender.replaceTrack === 'function') {
      if (restoreTrack) {
        restoreTrack.enabled = this.cameraTrackWasEnabled;
        await sender.replaceTrack(restoreTrack);
      } else {
        await sender.replaceTrack(null);
      }
    }
  }

  async switchCamera(): Promise<CameraFacingMode | null> {
    if (this.closed || !this.pc || this.kind !== 'video' || !this.localStream) {
      return null;
    }
    if (this.screenStream) {
      return this.currentFacingMode;
    }

    const nextFacing: CameraFacingMode = this.currentFacingMode === 'user' ? 'environment' : 'user';
    let videoConstraint: MediaTrackConstraints = { facingMode: { ideal: nextFacing } };

    if (this.enumerateDevices) {
      try {
        const devices = await this.enumerateDevices();
        const videoInputs = devices.filter((d) => d.kind === 'videoinput' && d.deviceId);
        if (videoInputs.length > 1) {
          const currentIdx = videoInputs.findIndex((d) => d.deviceId === this.currentVideoDeviceId);
          const nextDevice = videoInputs[(currentIdx + 1) % videoInputs.length];
          if (nextDevice) {
            videoConstraint = { deviceId: { exact: nextDevice.deviceId } };
          }
        }
      } catch {
        // Fall back to facingMode toggle cleanly.
      }
    }

    const newVideoStream = await this.getUserMedia({
      audio: false,
      video: videoConstraint,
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
    const sender = this.findVideoSender();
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

    this.currentVideoDeviceId = nextVideoTrack.getSettings?.().deviceId ?? null;
    this.currentFacingMode = nextFacing;
    return nextFacing;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.pendingRemoteCandidates = [];

    if (this.screenStream) {
      for (const track of this.screenStream.getTracks()) {
        track.onended = null;
        track.stop();
      }
      this.screenStream = null;
    }

    if (this.cameraTrackBackup) {
      this.cameraTrackBackup.stop();
      this.cameraTrackBackup = null;
    }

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
    this.videoSender = null;
  }
}

import { canScreenShare, type CallKind, type CameraFacingMode } from './callTypes';

export { canScreenShare };

export interface WebRtcSessionCallbacks {
  onIceCandidate: (candidate: RTCIceCandidateInit) => void;
  onRemoteStream: (stream: MediaStream) => void;
  onConnectionStateChange: (state: RTCPeerConnectionState) => void;
  onScreenShareEnded?: () => void;
  onScreenAudioEnded?: () => void;
  onNegotiationOffer?: (offer: RTCSessionDescriptionInit) => void;
}

export interface AudioGainNodeLike {
  gain: { value: number };
  connect: (destination: unknown) => unknown;
  disconnect: () => void;
}

export interface AudioSourceNodeLike {
  connect: (destination: unknown) => unknown;
  disconnect: () => void;
}

export interface AudioDestinationNodeLike {
  stream: MediaStream;
}

export interface AudioContextLike {
  state?: string;
  createMediaStreamSource: (stream: MediaStream) => AudioSourceNodeLike;
  createGain: () => AudioGainNodeLike;
  createMediaStreamDestination: () => AudioDestinationNodeLike;
  close: () => Promise<void> | void;
  resume?: () => Promise<void>;
}

export interface WebRtcSessionDeps {
  createPeerConnection?: (config: RTCConfiguration) => RTCPeerConnection;
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  getDisplayMedia?: (constraints: DisplayMediaStreamOptions) => Promise<MediaStream>;
  enumerateDevices?: () => Promise<MediaDeviceInfo[]>;
  createAudioContext?: () => AudioContextLike;
  createMediaStream?: (tracks: MediaStreamTrack[]) => MediaStream;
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
 * via replaceTrack (preserving active call), optional tab/system audio mixing
 * via AudioContext GainNodes, and complete track + handle teardown.
 *
 * Loaded dynamically from useCoupleCalls so WebRTC logic stays out of the
 * initial entry bundle.
 */
export class WebRtcCallSession {
  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private cameraTrackBackup: MediaStreamTrack | null = null;
  private cameraTrackWasEnabled = true;
  private rawMicTrack: MediaStreamTrack | null = null;
  private screenStream: MediaStream | null = null;
  private remoteStream: MediaStream | null = null;
  private videoSender: RTCRtpSender | null = null;
  private audioSender: RTCRtpSender | null = null;
  private audioContext: AudioContextLike | null = null;
  private micSourceNode: AudioSourceNodeLike | null = null;
  private micGainNode: AudioGainNodeLike | null = null;
  private screenSourceNode: AudioSourceNodeLike | null = null;
  private screenGainNode: AudioGainNodeLike | null = null;
  private micMuted = false;
  private screenAudioMuted = false;
  private screenAudioActive = false;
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
  private readonly createAudioContext: (() => AudioContextLike) | null;
  private readonly createMediaStream: (tracks: MediaStreamTrack[]) => MediaStream;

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
    this.createAudioContext =
      deps.createAudioContext ??
      (typeof window !== 'undefined'
        ? (() => {
            const Ctor =
              window.AudioContext ??
              (window as unknown as { webkitAudioContext?: typeof AudioContext })
                .webkitAudioContext;
            return Ctor ? () => new Ctor() as unknown as AudioContextLike : null;
          })()
        : null);
    this.createMediaStream =
      deps.createMediaStream ?? ((tracks) => new MediaStream(tracks));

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

  hasScreenAudio(): boolean {
    return this.screenAudioActive;
  }

  isScreenAudioMuted(): boolean {
    return this.screenAudioMuted;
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
      if (track.kind === 'audio') {
        this.rawMicTrack = track;
        if (sender) this.audioSender = sender;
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

  private findAudioSender(): RTCRtpSender | null {
    if (!this.pc) return null;
    if (this.audioSender) return this.audioSender;
    const found = this.pc.getSenders().find((s) => s.track?.kind === 'audio') ?? null;
    if (found) this.audioSender = found;
    return found;
  }

  setMuted(muted: boolean): void {
    this.micMuted = muted;
    // When mixing mic + display audio, mute only the mic gain node so shared
    // tab/system audio stays audible to the partner.
    if (this.screenAudioActive && this.micGainNode) {
      this.micGainNode.gain.value = muted ? 0 : 1;
      return;
    }
    if (!this.localStream) return;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = !muted;
    }
  }

  setScreenAudioMuted(muted: boolean): void {
    this.screenAudioMuted = muted;
    if (this.screenGainNode) {
      this.screenGainNode.gain.value = muted ? 0 : 1;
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

  private async requestDisplayStreamWithAudioFallback(): Promise<MediaStream> {
    const withAudio = {
      video: true,
      audio: true,
      systemAudio: 'include',
    } as DisplayMediaStreamOptions;
    try {
      return await this.getDisplayMedia(withAudio);
    } catch (err) {
      const name = err && typeof err === 'object' ? (err as { name?: string }).name : undefined;
      // Do not re-prompt if the user explicitly cancelled or denied permission.
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'AbortError') {
        throw err;
      }
      return await this.getDisplayMedia({ video: true, audio: false });
    }
  }

  private async setupMixedAudio(displayAudioTrack: MediaStreamTrack): Promise<boolean> {
    if (!this.createAudioContext) return false;
    const micTrack = this.rawMicTrack ?? this.localStream?.getAudioTracks()[0] ?? null;
    const audioSender = this.findAudioSender();
    if (!micTrack || !audioSender || typeof audioSender.replaceTrack !== 'function') {
      return false;
    }

    try {
      const ctx = this.createAudioContext();
      if (typeof ctx.resume === 'function' && ctx.state === 'suspended') {
        await ctx.resume();
      }
      const dest = ctx.createMediaStreamDestination();

      // Keep raw mic enabled inside the mixer; control mic mute via micGainNode.
      micTrack.enabled = true;
      const micSource = ctx.createMediaStreamSource(this.createMediaStream([micTrack]));
      const micGain = ctx.createGain();
      micGain.gain.value = this.micMuted ? 0 : 1;
      micSource.connect(micGain);
      micGain.connect(dest);

      const screenSource = ctx.createMediaStreamSource(this.createMediaStream([displayAudioTrack]));
      const screenGain = ctx.createGain();
      screenGain.gain.value = this.screenAudioMuted ? 0 : 1;
      screenSource.connect(screenGain);
      screenGain.connect(dest);

      const mixedTrack = dest.stream.getAudioTracks()[0];
      if (!mixedTrack) {
        micSource.disconnect();
        micGain.disconnect();
        screenSource.disconnect();
        screenGain.disconnect();
        await ctx.close();
        return false;
      }

      await audioSender.replaceTrack(mixedTrack);

      this.audioContext = ctx;
      this.micSourceNode = micSource;
      this.micGainNode = micGain;
      this.screenSourceNode = screenSource;
      this.screenGainNode = screenGain;
      this.screenAudioActive = true;

      displayAudioTrack.onended = () => {
        if (this.closed || !this.screenAudioActive) return;
        void this.teardownMixedAudio().then(() => {
          this.callbacks.onScreenAudioEnded?.();
        });
      };

      return true;
    } catch {
      await this.teardownMixedAudio();
      return false;
    }
  }

  private async teardownMixedAudio(): Promise<void> {
    const hadMixer = this.screenAudioActive || this.audioContext !== null;
    this.screenAudioActive = false;
    this.screenAudioMuted = false;

    const micSource = this.micSourceNode;
    const micGain = this.micGainNode;
    const screenSource = this.screenSourceNode;
    const screenGain = this.screenGainNode;
    const ctx = this.audioContext;

    this.micSourceNode = null;
    this.micGainNode = null;
    this.screenSourceNode = null;
    this.screenGainNode = null;
    this.audioContext = null;

    if (hadMixer && !this.closed && this.pc) {
      const audioSender = this.findAudioSender();
      const rawMic = this.rawMicTrack ?? this.localStream?.getAudioTracks()[0] ?? null;
      if (rawMic) {
        rawMic.enabled = !this.micMuted;
      }
      if (audioSender && typeof audioSender.replaceTrack === 'function' && rawMic) {
        try {
          await audioSender.replaceTrack(rawMic);
        } catch {
          // Ignore replaceTrack race during hangup.
        }
      }
    }

    try {
      micSource?.disconnect();
      micGain?.disconnect();
      screenSource?.disconnect();
      screenGain?.disconnect();
    } catch {
      // Ignore already-disconnected node errors.
    }

    if (ctx) {
      try {
        await ctx.close();
      } catch {
        // Ignore already-closed AudioContext errors.
      }
    }
  }

  async startScreenShare(): Promise<MediaStream | null> {
    if (this.closed || !this.pc || this.screenStream) {
      return this.screenStream;
    }
    const displayStream = await this.requestDisplayStreamWithAudioFallback();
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

    const displayAudioTrack = displayStream.getAudioTracks?.()[0];
    if (displayAudioTrack) {
      await this.setupMixedAudio(displayAudioTrack);
    }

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

    await this.teardownMixedAudio();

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

    // Tear down audio mixing synchronously so no AudioContext leaks.
    const micSource = this.micSourceNode;
    const micGain = this.micGainNode;
    const screenSource = this.screenSourceNode;
    const screenGain = this.screenGainNode;
    const ctx = this.audioContext;
    this.micSourceNode = null;
    this.micGainNode = null;
    this.screenSourceNode = null;
    this.screenGainNode = null;
    this.audioContext = null;
    this.screenAudioActive = false;
    this.screenAudioMuted = false;

    try {
      micSource?.disconnect();
      micGain?.disconnect();
      screenSource?.disconnect();
      screenGain?.disconnect();
    } catch {
      // Ignore already-disconnected nodes.
    }
    if (ctx) {
      try {
        void ctx.close();
      } catch {
        // Ignore already-closed AudioContext errors.
      }
    }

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
    this.rawMicTrack = null;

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
    this.audioSender = null;
  }
}

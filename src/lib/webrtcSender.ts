import {
  mediaDevices,
  MediaStream,
  RTCPeerConnection,
  RTCIceCandidate,
  RTCSessionDescription,
} from 'react-native-webrtc';
import { setCameraLight } from './cameraLight';
import { PairingRejectedError, SignalingClient, type SignalMessage } from './signaling';
import { keepUpright, stopKeepingUpright } from './uprightVideo';

export type ConnectionStatus =
  | 'starting'
  | 'negotiating'
  | 'connected'
  | 'reconnecting'
  | 'ended' // the desktop removed this phone or was restarted: scan again
  | 'error'; // the camera could not be opened

export interface WebRTCDiagnostics {
  iceConnectionState: string;
  iceGatheringState: string;
  signalingState: string;
  localCandidateCount: number;
  remoteCandidateCount: number;
  lastError: string | null;
}

type Track = ReturnType<MediaStream['getTracks']>[number];

const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }];
/** How long one attempt may take before starting over. */
const CONNECT_TIMEOUT_MS = 10000;
/** WebRTC often recovers from a short Wi-Fi dip by itself; give it a moment. */
const DISCONNECT_GRACE_MS = 4000;
const RETRY_DELAY_MS = 2000;

/** 720p matches the desktop's output. WebRTC lowers it by itself on bad Wi-Fi. */
const videoConstraints = (facingMode: 'user' | 'environment') => ({
  facingMode,
  width: { ideal: 1280 },
  height: { ideal: 720 },
  frameRate: { ideal: 30 },
});

/**
 * Owns the camera and the connection to the desktop. The camera stays open
 * for the whole session while the connection behind it is re-made as often
 * as needed: any drop is retried until the person disconnects or the desktop
 * says the pairing is over.
 */
export class WebRTCSender {
  private signaling: SignalingClient | null = null;
  private pc: RTCPeerConnection | null = null;
  private stream: MediaStream | null = null;
  private videoTrack: Track | null = null;
  private videoSender: any = null;
  private pendingCandidates: RTCIceCandidateInit[] = [];
  private facingMode: 'user' | 'environment' = 'environment';
  private finished = false;
  private restartingCamera = false;
  private lightOn = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private attemptTimer: ReturnType<typeof setTimeout> | null = null;

  private onStatus: ((status: ConnectionStatus) => void) | null = null;
  private onLocalStream: ((stream: MediaStream) => void) | null = null;
  private onDiag: ((diag: WebRTCDiagnostics) => void) | null = null;
  private localCandidateCount = 0;
  private remoteCandidateCount = 0;
  private lastError: string | null = null;

  onStatusChange(cb: (status: ConnectionStatus) => void): void {
    this.onStatus = cb;
  }

  onLocalStreamReady(cb: (stream: MediaStream) => void): void {
    this.onLocalStream = cb;
  }

  onDiagnostics(cb: (diag: WebRTCDiagnostics) => void): void {
    this.onDiag = cb;
  }

  /** Takes over a SignalingClient that PairScreen has already joined with. */
  async start(client: SignalingClient): Promise<void> {
    this.signaling = client;
    client.onMessage((msg) => this.handleSignal(msg));
    client.onClose(() => this.scheduleRetry());
    this.setStatus('starting');

    try {
      const stream = (await mediaDevices.getUserMedia({
        video: videoConstraints(this.facingMode),
        audio: true,
      })) as unknown as MediaStream;
      if (this.finished) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.stream = stream;
      this.videoTrack = stream.getVideoTracks()[0] ?? null;
      if (this.videoTrack) keepUpright(this.videoTrack as any);
      this.onLocalStream?.(stream);
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String((err as any)?.message ?? err);
      this.finish('error');
      return;
    }

    this.setStatus('negotiating');
    await this.connectPeer();
  }

  /** Rejects if this camera has no light. */
  async setLight(on: boolean): Promise<void> {
    if (!this.videoTrack) return;
    await setCameraLight(this.videoTrack.id, on);
    this.lightOn = on;
  }

  /** The other camera always starts with the light off. */
  switchCamera(): void {
    const previous = this.facingMode;
    this.facingMode = previous === 'environment' ? 'user' : 'environment';
    this.lightOn = false;
    this.videoTrack?.applyConstraints(videoConstraints(this.facingMode) as any).catch((err: unknown) => {
      console.warn('Could not switch camera:', err);
      this.facingMode = previous;
    });
  }

  /**
   * Android takes the camera away while the app is in the background and does
   * not give it back, which would leave a frozen picture on the desktop. iOS
   * gives it back, but with the light off. Call this when the app returns to
   * the foreground.
   */
  async restartCamera(): Promise<void> {
    if (!this.videoTrack || this.finished || this.restartingCamera) return;
    this.restartingCamera = true;
    try {
      this.videoTrack.stop();
      const fresh = (await mediaDevices.getUserMedia({
        video: videoConstraints(this.facingMode),
      })) as unknown as MediaStream;
      const track = fresh.getVideoTracks()[0];
      if (this.finished) {
        track.stop();
        return;
      }
      this.videoTrack = track;
      keepUpright(track as any);
      await this.videoSender?.replaceTrack(track);
      this.onLocalStream?.(fresh);
      if (this.lightOn) await setCameraLight(track.id, true);
    } catch (err) {
      console.warn('Could not restart the camera:', err);
    } finally {
      this.restartingCamera = false;
    }
  }

  /** The person pressed Disconnect. */
  stop(): void {
    if (this.finished) return;
    this.signaling?.send({ type: 'leave' });
    this.finish(null);
  }

  private finish(status: ConnectionStatus | null): void {
    if (this.finished) return;
    this.finished = true;
    this.clearTimers();
    stopKeepingUpright();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.videoTrack?.stop();
    this.stream = null;
    this.videoTrack = null;
    this.closePeer();
    this.signaling?.disconnect();
    this.signaling = null;
    if (status) this.setStatus(status);
    this.emitDiagnostics();
  }

  private clearTimers(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.attemptTimer) clearTimeout(this.attemptTimer);
    this.retryTimer = null;
    this.attemptTimer = null;
  }

  private closePeer(): void {
    const pc = this.pc;
    this.pc = null; // first, so its closing events are ignored
    this.videoSender = null;
    this.pendingCandidates = [];
    pc?.close();
  }

  private async connectPeer(): Promise<void> {
    if (this.finished || !this.stream) return;
    this.closePeer();

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    this.pc = pc;
    const on = pc as any;

    on.onicecandidate = (event: any) => {
      if (!event.candidate || this.pc !== pc) return;
      this.localCandidateCount++;
      this.emitDiagnostics();
      const candidate = event.candidate.toJSON ? event.candidate.toJSON() : event.candidate;
      this.signaling?.send({ type: 'candidate', candidate });
    };

    on.onconnectionstatechange = () => {
      if (this.pc !== pc) return;
      const state = pc.connectionState;
      if (state === 'connected') {
        if (this.attemptTimer) clearTimeout(this.attemptTimer);
        this.attemptTimer = null;
        this.lastError = null;
        this.setStatus('connected');
      } else if (state === 'disconnected') {
        this.setStatus('reconnecting');
        this.scheduleRetry(DISCONNECT_GRACE_MS);
      } else if (state === 'failed') {
        this.scheduleRetry();
      }
      this.emitDiagnostics();
    };
    on.oniceconnectionstatechange = () => this.emitDiagnostics();
    on.onicegatheringstatechange = () => this.emitDiagnostics();
    on.onsignalingstatechange = () => this.emitDiagnostics();

    if (this.attemptTimer) clearTimeout(this.attemptTimer);
    this.attemptTimer = setTimeout(() => {
      this.attemptTimer = null;
      if (this.pc !== pc || pc.connectionState === 'connected') return;
      this.lastError = 'No answer from the desktop app';
      this.scheduleRetry();
    }, CONNECT_TIMEOUT_MS);

    try {
      if (this.videoTrack) this.videoSender = pc.addTrack(this.videoTrack as any, this.stream);
      this.stream.getAudioTracks().forEach((t) => pc.addTrack(t, this.stream as MediaStream));
      const offer = await pc.createOffer({});
      await pc.setLocalDescription(offer);
      if (this.pc === pc) this.signaling?.send({ type: 'offer', sdp: offer.sdp ?? '' });
    } catch (err) {
      if (this.pc !== pc) return;
      this.noteError(err);
      this.scheduleRetry();
    }
  }

  /** Restores whatever is missing - the socket, the video, or both. */
  private scheduleRetry(delay = RETRY_DELAY_MS): void {
    if (this.finished || this.retryTimer) return;
    if (this.stream && this.pc?.connectionState !== 'connected') this.setStatus('reconnecting');
    // The handle stays set until the attempt is over, so attempts never overlap.
    this.retryTimer = setTimeout(async () => {
      let again = false;
      try {
        const recovered = this.pc?.connectionState === 'connected' && this.signaling?.isOpen;
        if (!recovered) {
          await this.signaling?.reconnect();
          if (this.pc?.connectionState !== 'connected') await this.connectPeer();
        }
      } catch (err) {
        if (err instanceof PairingRejectedError) {
          this.finish('ended');
          return;
        }
        this.noteError(err);
        again = true;
      }
      this.retryTimer = null;
      if (again) this.scheduleRetry();
    }, delay);
  }

  private async handleSignal(msg: SignalMessage): Promise<void> {
    const pc = this.pc;

    switch (msg.type) {
      case 'answer':
        if (!pc || !msg.sdp) break;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription({ type: 'answer', sdp: msg.sdp }));
          const queued = this.pendingCandidates;
          this.pendingCandidates = [];
          for (const c of queued) await this.addCandidate(pc, c);
        } catch (err) {
          this.noteError(err);
        }
        break;

      case 'candidate':
        if (!pc || !msg.candidate) break;
        this.remoteCandidateCount++;
        this.emitDiagnostics();
        // Not allowed before the answer has been applied.
        if (pc.remoteDescription) await this.addCandidate(pc, msg.candidate);
        else this.pendingCandidates.push(msg.candidate);
        break;

      case 'peer-left':
        this.finish('ended');
        break;
    }
  }

  private async addCandidate(pc: RTCPeerConnection, candidate: RTCIceCandidateInit): Promise<void> {
    try {
      await pc.addIceCandidate(new RTCIceCandidate(candidate as any));
    } catch (err) {
      // One unusable network path out of several is not a failure.
      console.warn('Ignoring ICE candidate:', err);
    }
  }

  private noteError(err: unknown): void {
    console.warn('WebRTC sender:', err);
    this.lastError = err instanceof Error ? err.message : String(err);
    this.emitDiagnostics();
  }

  private emitDiagnostics(): void {
    const pc = this.pc as any;
    this.onDiag?.({
      iceConnectionState: pc?.iceConnectionState ?? '-',
      iceGatheringState: pc?.iceGatheringState ?? '-',
      signalingState: pc?.signalingState ?? '-',
      localCandidateCount: this.localCandidateCount,
      remoteCandidateCount: this.remoteCandidateCount,
      lastError: this.lastError,
    });
  }

  private setStatus(status: ConnectionStatus): void {
    this.onStatus?.(status);
  }
}

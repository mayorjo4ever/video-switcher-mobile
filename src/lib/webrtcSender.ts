import {
  mediaDevices,
  MediaStream,
  RTCPeerConnection,
  RTCIceCandidate,
  RTCSessionDescription,
} from 'react-native-webrtc';
import { SignalingClient, type SignalMessage } from './signaling';

// Note: 'connecting-signal' / 'waiting-for-peer' are no longer states this
// class goes through - PairScreen now owns the WebSocket connection and
// waits for the 'joined' ack itself before handing off an already-joined
// client, so by the time start() is called here we go straight to offer
// negotiation.
export type ConnectionStatus = 'idle' | 'negotiating' | 'connected' | 'disconnected' | 'timeout' | 'error';

export interface WebRTCDiagnostics {
  iceConnectionState: string;
  iceGatheringState: string;
  signalingState: string;
  localCandidateCount: number;
  remoteCandidateCount: number;
  lastError: string | null;
}

const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }];
const CONNECT_TIMEOUT_MS = 8000;

export class WebRTCSender {
  private signaling: SignalingClient | null = null;
  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private onStatus: ((status: ConnectionStatus) => void) | null = null;
  private onLocalStream: ((stream: MediaStream) => void) | null = null;
  private onDiag: ((diag: WebRTCDiagnostics) => void) | null = null;
  private cameraFacing: 'front' | 'back' = 'back';
  private connectTimeoutId: ReturnType<typeof setTimeout> | null = null;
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

  /**
   * Takes over an already-connected, already-joined SignalingClient (owned
   * and confirmed by PairScreen) and starts WebRTC negotiation immediately
   * - no need to wait for another 'joined' message since that already
   * happened before this was called.
   */
  async start(client: SignalingClient, code: string): Promise<void> {
    console.log(`[WebRTCSender] Taking over already-joined session ${code}`);
    this.signaling = client;
    this.setStatus('negotiating');

    // Camera + mic capture - this IS the getUserMedia the desktop's picker
    // will eventually treat as just another video/audio source. Capped at
    // 720p ideal - WebRTC's encoder adapts bitrate to network conditions
    // on its own, unlike the old MJPEG approach where resolution directly
    // determined capture speed, so a full quality-preset UI matters less
    // here than it did there.
    this.localStream = (await mediaDevices.getUserMedia({
      video: {
        facingMode: this.cameraFacing,
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: true,
    })) as unknown as MediaStream;
    this.onLocalStream?.(this.localStream);

    this.pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

    this.localStream.getTracks().forEach((track) => {
      this.pc?.addTrack(track, this.localStream as MediaStream);
    });

    this.pc.onicecandidate = (event: any) => {
      if (event.candidate) {
        this.localCandidateCount++;
        this.emitDiagnostics();
        const candidate = event.candidate.toJSON ? event.candidate.toJSON() : event.candidate;
        this.signaling?.send({ type: 'candidate', candidate });
      }
    };

    this.pc.onconnectionstatechange = () => {
      const state = this.pc?.connectionState;
      if (state === 'connected') {
        this.setStatus('connected');
        if (this.connectTimeoutId) {
          clearTimeout(this.connectTimeoutId);
          this.connectTimeoutId = null;
        }
      } else if (state === 'disconnected' || state === 'failed') {
        this.setStatus('disconnected');
      }
      this.emitDiagnostics();
    };

    (this.pc as any).oniceconnectionstatechange = () => this.emitDiagnostics();
    (this.pc as any).onicegatheringstatechange = () => this.emitDiagnostics();
    (this.pc as any).onsignalingstatechange = () => this.emitDiagnostics();

    // Replaces PairScreen's own onMessage/onClose handlers on this same
    // client instance - SignalingClient holds a single callback, not a
    // list, so this handoff is clean.
    client.onMessage((msg) => this.handleSignal(msg));
    client.onClose(() => this.setStatus('disconnected'));

    // If negotiation stalls after handoff (offer/answer/ICE never
    // completing), fail loudly rather than sitting at "negotiating"
    // forever with no signal to the user that something is wrong.
    this.connectTimeoutId = setTimeout(() => {
      if (this.pc?.connectionState !== 'connected') {
        this.setStatus('timeout');
        this.signaling?.disconnect();
      }
    }, CONNECT_TIMEOUT_MS);

    this.emitDiagnostics();
    await this.createAndSendOffer();
  }

  switchCamera(): void {
    this.cameraFacing = this.cameraFacing === 'back' ? 'front' : 'back';
    const videoTrack = this.localStream?.getVideoTracks()[0] as any;
    videoTrack?._switchCamera?.();
  }

  stop(): void {
    if (this.connectTimeoutId) {
      clearTimeout(this.connectTimeoutId);
      this.connectTimeoutId = null;
    }
    this.localStream?.getTracks().forEach((t) => t.stop());
    this.localStream = null;
    this.pc?.close();
    this.pc = null;
    this.signaling?.disconnect();
    this.signaling = null;
    this.setStatus('idle');
  }

  private async handleSignal(msg: SignalMessage): Promise<void> {
    if (!this.pc) return;

    switch (msg.type) {
      case 'answer':
        if (!msg.sdp) {
          this.reportError(new Error('Received an answer with no SDP'));
          break;
        }
        try {
          await this.pc.setRemoteDescription(
            new RTCSessionDescription({ type: 'answer', sdp: msg.sdp }),
          );
        } catch (err) {
          this.reportError(err);
        }
        break;

      case 'candidate':
        if (!msg.candidate) break;
        try {
          this.remoteCandidateCount++;
          this.emitDiagnostics();
          await this.pc.addIceCandidate(new RTCIceCandidate(msg.candidate as any));
        } catch (err) {
          this.reportError(err);
        }
        break;

      case 'peer-left':
        this.setStatus('disconnected');
        break;

      case 'error':
        this.reportError(new Error(msg.message ?? 'Unknown signaling error'));
        break;
    }
  }

  private reportError(err: unknown): void {
    console.warn('WebRTC sender error:', err);
    this.lastError = err instanceof Error ? err.message : String(err);
    this.setStatus('error');
    this.emitDiagnostics();
  }

  private async createAndSendOffer(): Promise<void> {
    if (!this.pc) return;
    const offer = await this.pc.createOffer({});
    await this.pc.setLocalDescription(offer);
    this.signaling?.send({ type: 'offer', sdp: offer.sdp ?? '' });
  }

  private emitDiagnostics(): void {
    if (!this.pc || !this.onDiag) return;
    this.onDiag({
      iceConnectionState: (this.pc as any).iceConnectionState ?? 'unknown',
      iceGatheringState: (this.pc as any).iceGatheringState ?? 'unknown',
      signalingState: (this.pc as any).signalingState ?? 'unknown',
      localCandidateCount: this.localCandidateCount,
      remoteCandidateCount: this.remoteCandidateCount,
      lastError: this.lastError,
    });
  }

  private setStatus(status: ConnectionStatus): void {
    this.onStatus?.(status);
  }
}

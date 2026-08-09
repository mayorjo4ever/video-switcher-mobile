import {
  mediaDevices,
  MediaStream,
  RTCPeerConnection,
  RTCIceCandidate,
  RTCSessionDescription,
} from 'react-native-webrtc';
import { SignalingClient, type SignalMessage } from './signaling';

export type ConnectionStatus =
  | 'idle'
  | 'connecting-signal'
  | 'waiting-for-peer'
  | 'negotiating'
  | 'connected'
  | 'disconnected'
  | 'error';

const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }];

export class WebRTCSender {
  private signaling = new SignalingClient();
  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private onStatus: ((status: ConnectionStatus) => void) | null = null;
  private onLocalStream: ((stream: MediaStream) => void) | null = null;
  private cameraFacing: 'front' | 'back' = 'back';

  onStatusChange(cb: (status: ConnectionStatus) => void): void {
    this.onStatus = cb;
  }

  onLocalStreamReady(cb: (stream: MediaStream) => void): void {
    this.onLocalStream = cb;
  }

  async start(ip: string, port: number, code: string): Promise<void> {
    this.setStatus('connecting-signal');

    // Camera + mic capture - this IS the getUserMedia the desktop's picker
    // will eventually treat as just another video/audio source.
    this.localStream = (await mediaDevices.getUserMedia({
      video: { facingMode: this.cameraFacing },
      audio: true,
    })) as unknown as MediaStream;
    this.onLocalStream?.(this.localStream);

    this.pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

    this.localStream.getTracks().forEach((track) => {
      this.pc?.addTrack(track, this.localStream as MediaStream);
    });

    this.pc.onicecandidate = (event: any) => {
      if (event.candidate) {
        this.signaling.send({ type: 'ice-candidate', candidate: event.candidate });
      }
    };

    this.pc.onconnectionstatechange = () => {
      const state = this.pc?.connectionState;
      if (state === 'connected') this.setStatus('connected');
      else if (state === 'disconnected' || state === 'failed') this.setStatus('disconnected');
    };

    this.signaling.onMessage((msg) => this.handleSignal(msg));
    this.signaling.onOpen(() => this.setStatus('waiting-for-peer'));
    this.signaling.onClose(() => this.setStatus('disconnected'));

    this.signaling.connect(ip, port, code);
  }

  switchCamera(): void {
    this.cameraFacing = this.cameraFacing === 'back' ? 'front' : 'back';
    const videoTrack = this.localStream?.getVideoTracks()[0] as any;
    // react-native-webrtc's MediaStreamTrack exposes _switchCamera on
    // most platforms for a fast in-place flip without renegotiating.
    videoTrack?._switchCamera?.();
  }

  stop(): void {
    this.localStream?.getTracks().forEach((t) => t.stop());
    this.localStream = null;
    this.pc?.close();
    this.pc = null;
    this.signaling.disconnect();
    this.setStatus('idle');
  }

  private async handleSignal(msg: SignalMessage): Promise<void> {
    if (!this.pc) return;

    switch (msg.type) {
      case 'joined':
        // Desktop confirmed the pairing session - we're the offering side
        // since we're the one with media to send.
        this.setStatus('negotiating');
        await this.createAndSendOffer();
        break;

      case 'answer':
        await this.pc.setRemoteDescription(
          new RTCSessionDescription({ type: 'answer', sdp: msg.sdp }),
        );
        break;

      case 'ice-candidate':
        try {
          await this.pc.addIceCandidate(new RTCIceCandidate(msg.candidate as any));
        } catch (err) {
          console.warn('Failed to add ICE candidate', err);
        }
        break;

      case 'peer-left':
        this.setStatus('disconnected');
        break;

      case 'error':
        console.warn('Signaling error:', msg.message);
        this.setStatus('error');
        break;
    }
  }

  private async createAndSendOffer(): Promise<void> {
    if (!this.pc) return;
    const offer = await this.pc.createOffer({});
    await this.pc.setLocalDescription(offer);
    this.signaling.send({ type: 'offer', sdp: offer.sdp ?? '' });
  }

  private setStatus(status: ConnectionStatus): void {
    this.onStatus?.(status);
  }
}

export type SignalMessage =
  | { type: 'join'; code: string; role: 'sender' }
  | { type: 'joined' }
  | { type: 'offer'; sdp: string }
  | { type: 'answer'; sdp: string }
  | { type: 'ice-candidate'; candidate: unknown }
  | { type: 'peer-left' }
  | { type: 'error'; message: string };

/**
 * Thin wrapper around a WebSocket to the desktop app's local signaling
 * server. The desktop shows a QR code with { ip, port, code } - scanning it
 * gives us everything needed to connect here. Pairing code just confirms
 * we're joining the right session on that server (desktop may host more
 * than one pending pairing at once).
 */
export class SignalingClient {
  private ws: WebSocket | null = null;
  private onMessageCb: ((msg: SignalMessage) => void) | null = null;
  private onOpenCb: (() => void) | null = null;
  private onCloseCb: (() => void) | null = null;

  connect(ip: string, port: number, code: string): void {
    this.ws = new WebSocket(`ws://${ip}:${port}`);

    this.ws.onopen = () => {
      this.send({ type: 'join', code, role: 'sender' });
      this.onOpenCb?.();
    };

    this.ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as SignalMessage;
        this.onMessageCb?.(msg);
      } catch (err) {
        console.warn('Failed to parse signaling message', err);
      }
    };

    this.ws.onclose = () => {
      this.onCloseCb?.();
    };

    this.ws.onerror = (err) => {
      console.warn('Signaling socket error', err);
    };
  }

  send(msg: SignalMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  onMessage(cb: (msg: SignalMessage) => void): void {
    this.onMessageCb = cb;
  }

  onOpen(cb: () => void): void {
    this.onOpenCb = cb;
  }

  onClose(cb: () => void): void {
    this.onCloseCb = cb;
  }

  disconnect(): void {
    this.ws?.close();
    this.ws = null;
  }
}

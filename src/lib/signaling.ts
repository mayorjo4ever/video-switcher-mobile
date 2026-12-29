/**
 * Wire format shared with the desktop app's src/lib/signalTypes.ts - keep
 * both in sync.
 */
export interface SignalMessage {
  // 'leave' tells the desktop the person disconnected on purpose; a socket
  // that closes without it is treated as a dropped connection. 'peer-left'
  // coming from the desktop means it removed this phone.
  type: 'join' | 'joined' | 'offer' | 'answer' | 'candidate' | 'leave' | 'peer-left' | 'error';
  code?: string;
  sdp?: string;
  candidate?: RTCIceCandidateInit;
  message?: string;
}

/** The desktop answered but no longer knows this code, so retrying is useless. */
export class PairingRejectedError extends Error {}

const JOIN_TIMEOUT_MS = 8000;

export class SignalingClient {
  private ws: WebSocket | null = null;
  private url = '';
  private pairingCode = '';
  private onMessageCallback: ((msg: SignalMessage) => void) | null = null;
  private onCloseCallback: (() => void) | null = null;

  /** Resolves once the desktop has accepted the pairing code. */
  connect(serverUrl: string, pairingCode: string): Promise<void> {
    let url = serverUrl.trim();
    if (url.startsWith('http://')) {
      url = url.replace('http://', 'ws://');
    } else if (!url.startsWith('ws://') && !url.startsWith('wss://')) {
      url = `ws://${url}`;
    }
    this.url = url;
    this.pairingCode = pairingCode;
    return this.reconnect();
  }

  /** Opens a new socket to the same desktop with the same code. */
  reconnect(): Promise<void> {
    this.disconnect();
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      let joined = false;

      const fail = (err: Error) => {
        clearTimeout(timer);
        if (this.ws === ws) this.disconnect();
        reject(err);
      };
      const timer = setTimeout(
        () => fail(new Error('The desktop app did not answer. Check that both are on the same Wi-Fi.')),
        JOIN_TIMEOUT_MS,
      );

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'join', code: this.pairingCode }));
      };

      ws.onmessage = (event) => {
        if (this.ws !== ws) return;
        let msg: SignalMessage;
        try {
          msg = JSON.parse(event.data);
        } catch {
          console.warn('[SignalingClient] Ignoring a message that is not JSON');
          return;
        }
        if (joined) {
          this.onMessageCallback?.(msg);
        } else if (msg.type === 'joined') {
          joined = true;
          clearTimeout(timer);
          resolve();
        } else if (msg.type === 'error') {
          fail(new PairingRejectedError(msg.message ?? 'Invalid pairing code'));
        }
      };

      ws.onerror = () => {
        if (!joined) fail(new Error('Could not reach the desktop app.'));
      };

      ws.onclose = () => {
        if (!joined) {
          fail(new Error('The desktop app closed the connection.'));
        } else if (this.ws === ws) {
          this.ws = null;
          this.onCloseCallback?.();
        }
      };
    });
  }

  get isOpen(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  send(message: SignalMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    } else {
      console.warn(`[SignalingClient] Not connected, dropping "${message.type}"`);
    }
  }

  onMessage(cb: ((msg: SignalMessage) => void) | null): void {
    this.onMessageCallback = cb;
  }

  /** The socket dropped. Not called after disconnect(). */
  onClose(cb: (() => void) | null): void {
    this.onCloseCallback = cb;
  }

  disconnect(): void {
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }
}

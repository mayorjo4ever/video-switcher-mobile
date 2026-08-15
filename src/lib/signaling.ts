export interface SignalMessage {
  type: 'join' | 'joined' | 'offer' | 'answer' | 'candidate' | 'peer-left' | 'error';
  code?: string;
  sdp?: string;
  candidate?: RTCIceCandidateInit;
  message?: string;
}

export class SignalingClient {
  private ws: WebSocket | null = null;
  private onMessageCallback: ((msg: SignalMessage) => void) | null = null;
  private onErrorCallback: ((err: Event) => void) | null = null;
  private onCloseCallback: (() => void) | null = null;

  connect(serverUrl: string, pairingCode: string): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        // Ensure ws:// protocol scheme
        let formattedUrl = serverUrl.trim();
        if (formattedUrl.startsWith('http://')) {
          formattedUrl = formattedUrl.replace('http://', 'ws://');
        } else if (!formattedUrl.startsWith('ws://') && !formattedUrl.startsWith('wss://')) {
          formattedUrl = `ws://${formattedUrl}`;
        }

        console.log(`[SignalingClient] Connecting to ${formattedUrl}...`);
        this.ws = new WebSocket(formattedUrl);

        this.ws.onopen = () => {
          console.log('[SignalingClient] Connected via WebSocket. Sending join request...');
          // Immediately register with pairing code
          this.send({
            type: 'join',
            code: pairingCode
          });
          resolve();
        };

        this.ws.onmessage = (event) => {
          try {
            const data: SignalMessage = JSON.parse(event.data);
            console.log(`[SignalingClient] Received message:`, data.type);
            this.onMessageCallback?.(data);
          } catch (e) {
            console.error('[SignalingClient] Error parsing incoming message:', e);
          }
        };

        this.ws.onerror = (err) => {
          console.error('[SignalingClient] WebSocket Error:', err);
          this.onErrorCallback?.(err);
          reject(err);
        };

        this.ws.onclose = () => {
          console.log('[SignalingClient] Connection closed.');
          this.onCloseCallback?.();
        };
      } catch (err) {
        reject(err);
      }
    });
  }

  send(message: SignalMessage) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    } else {
      console.warn('[SignalingClient] Cannot send, WebSocket is not open.');
    }
  }

  onMessage(cb: (msg: SignalMessage) => void) {
    this.onMessageCallback = cb;
  }

  onError(cb: (err: Event) => void) {
    this.onErrorCallback = cb;
  }

  onClose(cb: () => void) {
    this.onCloseCallback = cb;
  }

  disconnect() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
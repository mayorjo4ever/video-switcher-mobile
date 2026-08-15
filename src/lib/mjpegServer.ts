import TcpSocket from 'react-native-tcp-socket';
import { Buffer } from 'buffer';

const BOUNDARY = 'frame';
// Nominal tick rate, not a real fps cap - the capturingRef guard means an
// in-flight capture blocks subsequent ticks, so actual throughput is
// bounded by how fast the phone's camera pipeline really is, not this
// number. Kept small so the loop doesn't add its own artificial delay
// on top of that.
const FRAME_TICK_MS = 33;

export type MjpegServerStatus = 'idle' | 'listening' | 'streaming' | 'error';

/**
 * Runs a minimal HTTP server over a raw TCP socket - just enough to serve
 * one endpoint (an MJPEG stream) to whichever client connects. Doesn't
 * bother parsing the incoming request beyond "some bytes arrived", since
 * there's only one thing this server does.
 */
export class MjpegServer {
  private server: ReturnType<typeof TcpSocket.createServer> | null = null;
  private captureFrame: (() => Promise<string | null>) | null = null; // returns base64 JPEG
  private frameTimer: ReturnType<typeof setInterval> | null = null;
  private activeSockets = new Set<InstanceType<typeof TcpSocket.Socket>>();
  private onStatus: ((status: MjpegServerStatus) => void) | null = null;
  private onClientCount: ((count: number) => void) | null = null;

  onStatusChange(cb: (status: MjpegServerStatus) => void): void {
    this.onStatus = cb;
  }

  onClientCountChange(cb: (count: number) => void): void {
    this.onClientCount = cb;
  }

  /** Called each frame tick to get the current camera frame as base64 JPEG. */
  setFrameProvider(fn: () => Promise<string | null>): void {
    this.captureFrame = fn;
  }

  start(port = 8080): Promise<number> {
    return new Promise((resolve, reject) => {
      const server = TcpSocket.createServer((socket) => {
        let handled = false;

        socket.on('data', () => {
          // Only care that a request arrived, not its contents - this
          // server has exactly one thing to serve.
          if (handled) return;
          handled = true;
          this.handleClient(socket);
        });

        socket.on('close', () => {
          this.activeSockets.delete(socket);
          this.onClientCount?.(this.activeSockets.size);
          if (this.activeSockets.size === 0) this.stopFrameLoop();
        });

        socket.on('error', () => {
          this.activeSockets.delete(socket);
          this.onClientCount?.(this.activeSockets.size);
        });
      });

      server.on('error', (err: Error) => {
        this.setStatus('error');
        reject(err);
      });

      server.listen({ port, host: '0.0.0.0' }, () => {
        this.server = server;
        this.setStatus('listening');
        resolve(port);
      });
    });
  }

  private handleClient(socket: InstanceType<typeof TcpSocket.Socket>): void {
    const headers =
      'HTTP/1.1 200 OK\r\n' +
      `Content-Type: multipart/x-mixed-replace; boundary=${BOUNDARY}\r\n` +
      // The desktop reads this stream via fetch(), which (unlike a plain
      // <img src>) is subject to CORS - without this header, Chromium
      // silently blocks every request and the desktop just loops forever
      // between "connecting" and "reconnecting" with nothing to show.
      'Access-Control-Allow-Origin: *\r\n' +
      'Cache-Control: no-cache\r\n' +
      'Connection: close\r\n' +
      '\r\n';
    socket.write(headers);
    this.activeSockets.add(socket);
    this.onClientCount?.(this.activeSockets.size);
    this.setStatus('streaming');
    this.startFrameLoop();
  }

  private startFrameLoop(): void {
    if (this.frameTimer) return;
    this.frameTimer = setInterval(async () => {
      if (!this.captureFrame || this.activeSockets.size === 0) return;
      const base64 = await this.captureFrame();
      if (!base64) return;

      const jpegBuffer = Buffer.from(base64, 'base64');
      const partHeader =
        `--${BOUNDARY}\r\n` + `Content-Type: image/jpeg\r\n` + `Content-Length: ${jpegBuffer.length}\r\n\r\n`;

      this.activeSockets.forEach((socket) => {
        try {
          socket.write(partHeader);
          socket.write(jpegBuffer);
          socket.write('\r\n');
        } catch {
          this.activeSockets.delete(socket);
        }
      });
    }, FRAME_TICK_MS);
  }

  private stopFrameLoop(): void {
    if (this.frameTimer) {
      clearInterval(this.frameTimer);
      this.frameTimer = null;
    }
    if (this.server) this.setStatus('listening');
  }

  stop(): void {
    this.stopFrameLoop();
    this.activeSockets.forEach((s) => s.destroy());
    this.activeSockets.clear();
    this.onClientCount?.(0);
    this.server?.close();
    this.server = null;
    this.setStatus('idle');
  }

  private setStatus(status: MjpegServerStatus): void {
    this.onStatus?.(status);
  }
}

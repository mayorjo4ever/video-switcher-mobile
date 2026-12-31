// Usage: node desktop-stand-in.js <port> <seconds>. Plays the desktop app: a
// pairing server that accepts code 1234, plus a page for a browser that
// receives the phone's stream. Succeeds once the phone is live.
const http = require('http');
const { WebSocketServer } = require('ws');

const [port, seconds] = process.argv.slice(2).map(Number);
const page = `<script>
  const ws = new WebSocket('ws://' + location.host);
  const send = (msg) => ws.send(JSON.stringify(msg));
  let pc;
  ws.onopen = () => send({ type: 'browser' });
  ws.onmessage = async ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.type === 'offer') {
      pc = new RTCPeerConnection();
      pc.onicecandidate = (e) => e.candidate && send({ type: 'candidate', candidate: e.candidate.toJSON() });
      pc.ontrack = (e) => send({ type: 'report', text: 'desktop got ' + e.track.kind });
      pc.onconnectionstatechange = () => send({ type: 'report', text: 'desktop ' + pc.connectionState });
      await pc.setRemoteDescription({ type: 'offer', sdp: msg.sdp });
      await pc.setLocalDescription();
      send({ type: 'answer', sdp: pc.localDescription.sdp });
    } else if (msg.type === 'candidate') {
      await pc.addIceCandidate(msg.candidate).catch(() => {});
    }
  };
</script>`;

let phone;
let browser;
const seen = new Set();
const wanted = [
  'module CameraLight present',
  'module UprightVideo present',
  'light ERR_NO_LIGHT',
  'wrong code: Invalid pairing code',
  'paired',
  'desktop got video',
  'desktop got audio',
  'status connected',
];

const finish = (code) => {
  const missing = wanted.filter((w) => !seen.has(w));
  if (code) console.log(`::error title=Pairing::Missing: ${missing.join(', ')}. Seen: ${[...seen].join(', ')}`);
  else console.log(`::notice title=Pairing::${[...seen].join(', ')}`);
  process.exit(code);
};
setTimeout(() => finish(1), seconds * 1000);

const server = http.createServer((_, res) => res.end(page));
new WebSocketServer({ server }).on('connection', (ws) => {
  const reply = (msg) => ws.send(JSON.stringify(msg));
  ws.on('message', (data) => {
    const msg = JSON.parse(data);
    if (msg.type === 'browser') browser = ws;
    else if (msg.type === 'report') {
      console.log(msg.text);
      seen.add(msg.text);
      if (wanted.every((w) => seen.has(w))) finish(0);
    } else if (msg.type === 'join') {
      if (msg.code !== '1234') return reply({ type: 'error', message: 'Invalid pairing code' });
      phone = ws;
      reply({ type: 'joined' });
    } else (ws === browser ? phone : browser)?.send(String(data));
  });
});
server.listen(port, '0.0.0.0');

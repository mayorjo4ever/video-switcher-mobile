/**
 * Replaces the app's own start file in the simulator, which has no camera to
 * scan a code with. Runs the app's real pairing and sending code against
 * desktop-stand-in.js and reports what happened.
 */
import { requireOptionalNativeModule, registerRootComponent } from 'expo';
import { createElement } from 'react';
import { View } from 'react-native';
import { setCameraLight } from '../../../src/lib/cameraLight';
import { connectThroughPrompt } from '../../../src/lib/localNetworkPrompt';
import { SignalingClient } from '../../../src/lib/signaling';
import { WebRTCSender } from '../../../src/lib/webrtcSender';

const url = process.env.EXPO_PUBLIC_CHECK_URL as string;

async function run(report: (text: string) => void) {
  for (const name of ['CameraLight', 'UprightVideo']) {
    report(`module ${name} ${requireOptionalNativeModule(name) ? 'present' : 'MISSING'}`);
  }
  await setCameraLight('none', true).catch((err) => report(`light ${err.code}`));

  const wrong = new SignalingClient();
  await connectThroughPrompt(() => wrong.connect(url, 'wrong')).catch((err) =>
    report(`wrong code: ${err.message}`),
  );

  const client = new SignalingClient();
  await connectThroughPrompt(() => client.connect(url, '1234'));
  report('paired');
  const sender = new WebRTCSender();
  sender.onStatusChange((status) => report(`status ${status}`));
  sender.onDiagnostics((d) => d.lastError && report(`problem ${d.lastError}`));
  await sender.start(client);
}

const socket = new WebSocket(url);
socket.onopen = () => {
  const report = (text: string) => socket.send(JSON.stringify({ type: 'report', text }));
  run(report).catch((err) => report(`FAILED ${err?.message ?? err}`));
};

registerRootComponent(() => createElement(View));

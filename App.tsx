import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { View, StyleSheet } from 'react-native';
import { PairScreen } from './src/screens/PairScreen';
import { StreamScreen } from './src/screens/StreamScreen';
import type { SignalingClient } from './src/lib/signaling';

interface ActiveSession {
  client: SignalingClient;
  code: string;
}

export default function App() {
  const [session, setSession] = useState<ActiveSession | null>(null);

  return (
    <View style={styles.root}>
      {session ? (
        <StreamScreen
          signalingClient={session.client}
          pairingCode={session.code}
          onDisconnect={() => setSession(null)}
        />
      ) : (
        <PairScreen onPairSuccess={(client, code) => setSession({ client, code })} />
      )}
      <StatusBar style="light" />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
});

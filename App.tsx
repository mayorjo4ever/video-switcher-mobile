import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { View, StyleSheet } from 'react-native';
import { PairScreen } from './src/screens/PairScreen';
import { StreamScreen } from './src/screens/StreamScreen';
import type { SignalingClient } from './src/lib/signaling';

export default function App() {
  const [client, setClient] = useState<SignalingClient | null>(null);

  return (
    <View style={styles.root}>
      {client ? (
        <StreamScreen signalingClient={client} onDisconnect={() => setClient(null)} />
      ) : (
        <PairScreen onPairSuccess={setClient} />
      )}
      <StatusBar style="light" />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
});

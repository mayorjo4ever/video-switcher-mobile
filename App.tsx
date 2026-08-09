import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { View, StyleSheet } from 'react-native';
import { PairScreen, type PairingInfo } from './src/screens/PairScreen';
import { StreamScreen } from './src/screens/StreamScreen';

export default function App() {
  const [pairing, setPairing] = useState<PairingInfo | null>(null);

  return (
    <View style={styles.root}>
      {pairing ? (
        <StreamScreen pairing={pairing} onDisconnect={() => setPairing(null)} />
      ) : (
        <PairScreen onPaired={setPairing} />
      )}
      <StatusBar style="light" />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
});

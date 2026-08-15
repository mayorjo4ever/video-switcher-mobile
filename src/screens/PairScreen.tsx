import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, Button, Alert, ActivityIndicator } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { SignalingClient } from '../lib/signaling';

interface PairScreenProps {
  onPairSuccess: (client: SignalingClient, code: string) => void;
}

export const PairScreen: React.FC<PairScreenProps> = ({ onPairSuccess }) => {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!permission) {
      requestPermission();
    }
  }, [permission]);

  const handleBarCodeScanned = async ({ data }: { data: string }) => {
    if (scanned || loading) return;
    setScanned(true);
    setLoading(true);

    try {
      console.log('[PairScreen] Scanned raw QR data:', data);

      let targetIp = '';
      let targetPort = 8080;
      let pairingCode = '';

      if (data.trim().startsWith('{')) {
        const parsed = JSON.parse(data);
        targetIp = parsed.ip;
        targetPort = parsed.port || 8080;
        pairingCode = parsed.code;
      } else if (data.includes('|')) {
        const parts = data.split('|');
        targetIp = parts[0];
        pairingCode = parts[1];
      } else {
        throw new Error('Unrecognized QR Code format');
      }

      const wsUrl = `ws://${targetIp}:${targetPort}`;
      console.log(`[PairScreen] Target WS URL: ${wsUrl}, Code: ${pairingCode}`);

      const client = new SignalingClient();

      client.onMessage((msg) => {
        if (msg.type === 'joined') {
          console.log('[PairScreen] Desktop accepted pairing code!');
          setLoading(false);
          onPairSuccess(client, pairingCode);
        } else if (msg.type === 'error') {
          setLoading(false);
          Alert.alert('Pairing Failed', msg.message || 'Invalid code');
          setScanned(false);
        }
      });

      await client.connect(wsUrl, pairingCode);

    } catch (err: any) {
      console.error('[PairScreen] Connection error:', err);
      setLoading(false);
      Alert.alert('Connection Error', err.message || 'Could not connect to desktop server');
      setScanned(false);
    }
  };

  if (!permission) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#0000ff" />
        <Text style={{ marginTop: 10 }}>Requesting camera permissions...</Text>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.center}>
        <Text style={{ textAlign: 'center', marginBottom: 20 }}>
          Camera access is required to scan the desktop QR code.
        </Text>
        <Button onPress={requestPermission} title="Grant Camera Permission" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView
        style={StyleSheet.absoluteFill}
        onBarcodeScanned={scanned ? undefined : handleBarCodeScanned}
        barcodeScannerSettings={{
          barcodeTypes: ['qr'],
        }}
      />
      
      {!scanned && !loading && (
        <View style={styles.instructionOverlay} pointerEvents="none">
          <View style={styles.scanBox} />
          <Text style={styles.hint}>Scan the pairing QR code shown in the desktop app</Text>
        </View>
      )}

      {loading && (
        <View style={styles.overlay}>
          <ActivityIndicator size="large" color="#ffffff" />
          <Text style={styles.overlayText}>Connecting to Desktop...</Text>
        </View>
      )}

      {scanned && !loading && (
        <View style={styles.buttonContainer}>
          <Button title="Tap to Scan Again" onPress={() => setScanned(false)} />
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  buttonContainer: {
    position: 'absolute',
    bottom: 40,
    left: 20,
    right: 20,
  },
  instructionOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scanBox: {
    width: 240,
    height: 240,
    borderWidth: 2,
    borderColor: '#4caf50',
    borderRadius: 16,
    backgroundColor: 'transparent',
  },
  hint: {
    marginTop: 20,
    color: '#fff',
    fontSize: 14,
    textAlign: 'center',
    paddingHorizontal: 32,
    backgroundColor: 'rgba(0,0,0,0.4)',
    paddingVertical: 6,
    borderRadius: 8,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  overlayText: {
    color: '#ffffff',
    marginTop: 15,
    fontSize: 16,
    fontWeight: 'bold',
  },
});
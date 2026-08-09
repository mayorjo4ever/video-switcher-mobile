import { useState } from 'react';
import { StyleSheet, Text, View, Alert } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';

export interface PairingInfo {
  ip: string;
  port: number;
  code: string;
}

interface PairScreenProps {
  onPaired: (info: PairingInfo) => void;
}

function parsePairingPayload(raw: string): PairingInfo | null {
  try {
    const data = JSON.parse(raw);
    if (typeof data.ip === 'string' && typeof data.port === 'number' && typeof data.code === 'string') {
      return { ip: data.ip, port: data.port, code: data.code };
    }
    return null;
  } catch {
    return null;
  }
}

export function PairScreen({ onPaired }: PairScreenProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);

  const handleScan = ({ data }: { data: string }) => {
    if (scanned) return;
    const pairing = parsePairingPayload(data);
    if (!pairing) {
      Alert.alert('Invalid QR code', 'This doesn\'t look like a pairing code from the desktop app.');
      return;
    }
    setScanned(true);
    onPaired(pairing);
  };

  if (!permission) {
    return <View style={styles.center} />;
  }

  if (!permission.granted) {
    return (
      <View style={styles.center}>
        <Text style={styles.text}>Camera access is needed to scan the pairing code.</Text>
        <Text style={styles.link} onPress={requestPermission}>
          Grant camera access
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={scanned ? undefined : handleScan}
      />
      <View style={styles.overlay}>
        <View style={styles.scanBox} />
        <Text style={styles.hint}>
          Scan the pairing QR code shown in the desktop app
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#121212',
  },
  text: { color: '#eaeaea', textAlign: 'center', marginBottom: 12 },
  link: { color: '#4caf50', fontWeight: '600' },
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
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
  },
});

import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import { RTCView, type MediaStream } from 'react-native-webrtc';
import { WebRTCSender, type ConnectionStatus } from '../lib/webrtcSender';
import type { PairingInfo } from './PairScreen';

interface StreamScreenProps {
  pairing: PairingInfo;
  onDisconnect: () => void;
}

const STATUS_LABEL: Record<ConnectionStatus, string> = {
  idle: 'Idle',
  'connecting-signal': 'Connecting…',
  'waiting-for-peer': 'Waiting for desktop…',
  negotiating: 'Negotiating…',
  connected: 'Live',
  disconnected: 'Disconnected',
  error: 'Connection error',
};

export function StreamScreen({ pairing, onDisconnect }: StreamScreenProps) {
  const senderRef = useRef<WebRTCSender | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);

  useEffect(() => {
    const sender = new WebRTCSender();
    senderRef.current = sender;
    sender.onStatusChange(setStatus);
    sender.onLocalStreamReady(setLocalStream);
    sender.start(pairing.ip, pairing.port, pairing.code);

    return () => {
      sender.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pairing]);

  const handleStop = () => {
    senderRef.current?.stop();
    onDisconnect();
  };

  const handleFlip = () => {
    senderRef.current?.switchCamera();
  };

  return (
    <View style={styles.container}>
      {localStream ? (
        <RTCView streamURL={localStream.toURL()} style={StyleSheet.absoluteFill} objectFit="cover" />
      ) : (
        <View style={styles.center}>
          <Text style={styles.text}>Starting camera…</Text>
        </View>
      )}

      <View style={styles.statusBar}>
        <View style={[styles.statusDot, status === 'connected' && styles.statusDotLive]} />
        <Text style={styles.statusText}>{STATUS_LABEL[status]}</Text>
      </View>

      <View style={styles.controls}>
        <TouchableOpacity style={styles.controlButton} onPress={handleFlip}>
          <Text style={styles.controlText}>Flip</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.controlButton, styles.stopButton]} onPress={handleStop}>
          <Text style={styles.controlText}>Disconnect</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  text: { color: '#eaeaea' },
  statusBar: {
    position: 'absolute',
    top: 48,
    left: 16,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    gap: 8,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#e57373',
  },
  statusDotLive: { backgroundColor: '#4caf50' },
  statusText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  controls: {
    position: 'absolute',
    bottom: 40,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
  },
  controlButton: {
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 24,
  },
  stopButton: { backgroundColor: 'rgba(200,50,50,0.85)' },
  controlText: { color: '#fff', fontWeight: '600' },
});

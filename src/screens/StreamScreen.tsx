import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import { RTCView, type MediaStream } from 'react-native-webrtc';
import { WebRTCSender, type ConnectionStatus, type WebRTCDiagnostics } from '../lib/webrtcSender';
import type { SignalingClient } from '../lib/signaling';

interface StreamScreenProps {
  /** Already connected and already joined - PairScreen confirmed the
   * 'joined' ack before handing this off. */
  signalingClient: SignalingClient;
  pairingCode: string;
  onDisconnect: () => void;
}

const STATUS_LABEL: Record<ConnectionStatus, string> = {
  idle: 'Idle',
  negotiating: 'Negotiating…',
  connected: 'Live',
  disconnected: 'Disconnected',
  timeout: 'Could not reach desktop',
  error: 'Connection error',
};

export function StreamScreen({ signalingClient, pairingCode, onDisconnect }: StreamScreenProps) {
  const senderRef = useRef<WebRTCSender | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [diag, setDiag] = useState<WebRTCDiagnostics | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);

  useEffect(() => {
    const sender = new WebRTCSender();
    senderRef.current = sender;
    sender.onStatusChange(setStatus);
    sender.onDiagnostics(setDiag);
    sender.onLocalStreamReady(setLocalStream);
    sender.start(signalingClient, pairingCode);

    return () => {
      sender.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signalingClient, pairingCode]);

  const handleStop = () => {
    senderRef.current?.stop();
    onDisconnect();
  };

  const handleFlip = () => {
    senderRef.current?.switchCamera();
  };

  const showDiagnostics = status !== 'connected' && status !== 'idle';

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

      {status === 'timeout' && (
        <View style={styles.hintBanner}>
          <Text style={styles.hintText}>
            Couldn't reach the desktop app. Make sure both devices are on the same Wi-Fi network
            (not a guest network) and that the desktop's firewall allows the app through.
          </Text>
        </View>
      )}

      {showDiagnostics && diag && (
        <View style={styles.diagBox}>
          <Text style={styles.diagText}>
            ICE: {diag.iceConnectionState} · gathering: {diag.iceGatheringState}
          </Text>
          <Text style={styles.diagText}>signaling: {diag.signalingState}</Text>
          <Text style={styles.diagText}>
            candidates local {diag.localCandidateCount} / remote {diag.remoteCandidateCount}
          </Text>
          {diag.lastError && <Text style={[styles.diagText, styles.diagError]}>{diag.lastError}</Text>}
        </View>
      )}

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
  hintBanner: {
    position: 'absolute',
    top: 100,
    left: 24,
    right: 24,
    backgroundColor: 'rgba(120,30,30,0.85)',
    borderRadius: 12,
    padding: 14,
  },
  hintText: { color: '#fff', fontSize: 13, textAlign: 'center', lineHeight: 18 },
  diagBox: {
    position: 'absolute',
    top: 100,
    left: 16,
    right: 16,
    backgroundColor: 'rgba(0,0,0,0.7)',
    borderRadius: 10,
    padding: 10,
    gap: 2,
  },
  diagText: { color: '#aaa', fontSize: 11, fontFamily: 'monospace' },
  diagError: { color: '#e57373' },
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

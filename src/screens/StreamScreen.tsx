import { useEffect, useRef, useState } from 'react';
import { Alert, AppState, Platform, StyleSheet, Text, View, TouchableOpacity, useWindowDimensions } from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import { RTCView, type MediaStream } from 'react-native-webrtc';
import { canControlLight } from '../lib/cameraLight';
import { WebRTCSender, type ConnectionStatus, type WebRTCDiagnostics } from '../lib/webrtcSender';
import type { SignalingClient } from '../lib/signaling';

interface StreamScreenProps {
  /** Already connected, and the desktop has accepted its pairing code. */
  signalingClient: SignalingClient;
  onDisconnect: () => void;
}

const STATUS_LABEL: Record<ConnectionStatus, string> = {
  starting: 'Starting camera…',
  negotiating: 'Connecting…',
  connected: 'Live',
  reconnecting: 'Reconnecting…',
  ended: 'Ended by the desktop',
  error: 'Camera not available',
};

const HINT: Partial<Record<ConnectionStatus, string>> = {
  reconnecting:
    'Trying to reach the desktop app again. Keep both devices on the same Wi-Fi network (not a guest network). ' +
    'If this never connects, allow the app through the firewall on the PC.',
  ended: 'Tap Scan again, then scan a new code from Add Phone on the desktop.',
  error: 'Allow the camera and microphone for this app in your phone settings, then scan again.',
};

export function StreamScreen({ signalingClient, onDisconnect }: StreamScreenProps) {
  const senderRef = useRef<WebRTCSender | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('starting');
  const [diag, setDiag] = useState<WebRTCDiagnostics | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [frontCamera, setFrontCamera] = useState(false);
  const [lightOn, setLightOn] = useState(false);
  const { width, height } = useWindowDimensions();

  // A locked screen would take the camera away in the middle of a service.
  useKeepAwake();

  useEffect(() => {
    const sender = new WebRTCSender();
    senderRef.current = sender;
    sender.onStatusChange(setStatus);
    sender.onDiagnostics(setDiag);
    sender.onLocalStreamReady(setLocalStream);
    sender.start(signalingClient);

    let wasInBackground = false;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        wasInBackground = true;
      } else if (state === 'active' && wasInBackground) {
        wasInBackground = false;
        sender.restartCamera();
      }
    });

    return () => {
      subscription.remove();
      sender.stop();
    };
  }, [signalingClient]);

  const flip = () => {
    senderRef.current?.switchCamera();
    setFrontCamera((front) => !front);
    setLightOn(false);
  };

  const toggleLight = async () => {
    const on = !lightOn;
    try {
      await senderRef.current?.setLight(on);
      setLightOn(on);
    } catch (err) {
      Alert.alert('Light not available', err instanceof Error ? err.message : String(err));
    }
  };

  const isOver = status === 'ended' || status === 'error';
  const hint = HINT[status];

  return (
    <View style={styles.container}>
      {localStream && !isOver && (
        <RTCView streamURL={localStream.toURL()} style={StyleSheet.absoluteFill} objectFit="contain" />
      )}

      <View style={styles.statusBar}>
        <View style={[styles.statusDot, status === 'connected' && styles.statusDotLive]} />
        <Text style={styles.statusText}>{STATUS_LABEL[status]}</Text>
      </View>

      {hint && (
        <View style={styles.hintBanner}>
          <Text style={styles.hintText}>{hint}</Text>
          {diag && (
            <Text style={styles.diagText}>
              ICE {diag.iceConnectionState} · {diag.signalingState} · candidates{' '}
              {diag.localCandidateCount}/{diag.remoteCandidateCount}
              {diag.lastError ? `\n${diag.lastError}` : ''}
            </Text>
          )}
        </View>
      )}

      {status === 'connected' && height > width && (
        <Text style={styles.rotateHint}>
          Turn the phone sideways to fill the screen on the computer.
        </Text>
      )}

      <View style={styles.controls}>
        {!isOver && (
          <TouchableOpacity style={styles.controlButton} onPress={flip}>
            <Text style={styles.controlText}>Flip</Text>
          </TouchableOpacity>
        )}
        {!isOver && localStream && canControlLight && !frontCamera && (
          <TouchableOpacity
            style={[styles.controlButton, lightOn && styles.lightOnButton]}
            onPress={toggleLight}
          >
            <Text style={[styles.controlText, lightOn && styles.lightOnText]}>
              {lightOn ? 'Light on' : 'Light off'}
            </Text>
          </TouchableOpacity>
        )}
        {/* Unmounting this screen stops the sender. */}
        <TouchableOpacity
          style={[styles.controlButton, !isOver && styles.stopButton]}
          onPress={onDisconnect}
        >
          <Text style={styles.controlText}>{isOver ? 'Scan again' : 'Disconnect'}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  statusBar: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 64 : 48, // below the notch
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
    top: Platform.OS === 'ios' ? 112 : 100,
    left: 24,
    right: 24,
    backgroundColor: 'rgba(120,30,30,0.85)',
    borderRadius: 12,
    padding: 14,
  },
  hintText: { color: '#fff', fontSize: 13, textAlign: 'center', lineHeight: 18 },
  diagText: { color: '#ddb0b0', fontSize: 11, textAlign: 'center', marginTop: 8 },
  rotateHint: {
    position: 'absolute',
    bottom: 104,
    left: 24,
    right: 24,
    color: '#fff',
    fontSize: 13,
    textAlign: 'center',
    textShadowColor: '#000',
    textShadowRadius: 4,
  },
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
  lightOnButton: { backgroundColor: '#ffd54f' },
  lightOnText: { color: '#222' },
  stopButton: { backgroundColor: 'rgba(200,50,50,0.85)' },
  controlText: { color: '#fff', fontWeight: '600' },
});

/**
 * App.tsx — Minimal BLE peer-discovery test harness.
 *
 * Purpose: verify that two physical phones running this exact app can
 * discover each other over BLE and exchange a small test payload,
 * BEFORE any other part of MeshSync (CRDT engine, database, UI) exists.
 *
 * Not part of the final app — throwaway scaffold for isolated testing.
 */

import React, { useEffect, useRef, useState } from "react";
import {
  SafeAreaView,
  View,
  Text,
  Button,
  FlatList,
  PermissionsAndroid,
  Platform,
  StyleSheet,
} from "react-native";
import { PeerDiscoveryManager } from "./ble/peerDiscoveryManager";

// Give each install of this test app a distinct fake identity so you
// can tell devices apart in the log while testing.
const MY_DEVICE_ID = `test-device-${Math.random().toString(36).slice(2, 8)}`;

interface LogEntry {
  time: string;
  message: string;
}

export default function App() {
  const [log, setLog] = useState<LogEntry[]>([]);
  const [running, setRunning] = useState(false);
  const managerRef = useRef<PeerDiscoveryManager | null>(null);

  function addLog(message: string) {
    setLog((prev) => [{ time: new Date().toLocaleTimeString(), message }, ...prev]);
  }

  async function requestPermissions(): Promise<boolean> {
    if (Platform.OS !== "android") return true;

    const apiLevel = Platform.constants?.Release
      ? parseInt(Platform.constants.Release, 10)
      : 0;

    const permissions =
      apiLevel >= 12
        ? [
            PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
            PermissionsAndroid.PERMISSIONS.BLUETOOTH_ADVERTISE,
            PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
          ]
        : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];

    const results = await PermissionsAndroid.requestMultiple(permissions);
    return Object.values(results).every((r) => r === PermissionsAndroid.RESULTS.GRANTED);
  }

  async function startTest() {
    const granted = await requestPermissions();
    if (!granted) {
      addLog("Permissions denied - cannot start BLE.");
      return;
    }

    addLog(`Starting as device: ${MY_DEVICE_ID}`);

    const manager = new PeerDiscoveryManager(MY_DEVICE_ID, "civilian", async (peerId, payload) => {
      addLog(`Received data from ${peerId}: "${payload}"`);
    });

    // Push a tiny, human-readable test payload instead of a real CRDT
    // state, so you can visually confirm data actually round-trips.
    manager.updateLocalPayload(`hello from ${MY_DEVICE_ID}`);

    await manager.start();
    managerRef.current = manager;
    setRunning(true);
    addLog("Scanning + advertising started.");
  }

  function stopTest() {
    managerRef.current?.stop();
    setRunning(false);
    addLog("Stopped.");
  }

  // Poll known peers every 3s just for the on-screen list — the manager
  // itself already logs discovery via the callback above.
  const [peerCount, setPeerCount] = useState(0);
  useEffect(() => {
    const t = setInterval(() => {
      setPeerCount(managerRef.current?.getKnownPeers().length ?? 0);
    }, 3000);
    return () => clearInterval(t);
  }, []);

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.title}>MeshSync BLE Test Harness</Text>
      <Text style={styles.subtitle}>My ID: {MY_DEVICE_ID}</Text>
      <Text style={styles.subtitle}>Peers known: {peerCount}</Text>

      <View style={styles.buttonRow}>
        <Button title="Start" onPress={startTest} disabled={running} />
        <Button title="Stop" onPress={stopTest} disabled={!running} />
      </View>

      <FlatList
        style={styles.log}
        data={log}
        keyExtractor={(_, i) => String(i)}
        renderItem={({ item }) => (
          <Text style={styles.logLine}>
            [{item.time}] {item.message}
          </Text>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, backgroundColor: "#fff" },
  title: { fontSize: 20, fontWeight: "700", marginBottom: 4 },
  subtitle: { fontSize: 13, color: "#555", marginBottom: 4 },
  buttonRow: { flexDirection: "row", justifyContent: "space-between", marginVertical: 12 },
  log: { flex: 1, marginTop: 8 },
  logLine: { fontSize: 12, color: "#222", marginBottom: 4, fontFamily: "monospace" },
});

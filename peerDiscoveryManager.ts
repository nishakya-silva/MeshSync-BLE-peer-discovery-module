/**
 * ble/peerDiscoveryManager.ts
 *
 * Top-level module the rest of the app interacts with. Wires together
 * the scanner (central role) and advertiser (peripheral role), tracks
 * currently-known peers for the `peers` local DB table (see ER diagram),
 * and hands off newly-pulled peer payloads to the CRDT merge engine.
 */

import { BleManager, Device } from "react-native-ble-plx";
import { AppState, AppStateStatus } from "react-native";
import { BlePeerScanner, estimateDistanceMeters } from "./scanner";
import { BlePeerAdvertiser } from "./advertiser";
import { FOREGROUND_SCAN_INTERVAL_MS, BACKGROUND_SCAN_INTERVAL_MS } from "./constants";

export interface DiscoveredPeer {
  deviceId: string;
  rssi: number | null;
  distanceMeters: number | null;
  lastSeenAt: number;
}

// Injected by the app's sync-engine module; kept generic here so this
// file has no dependency on the CRDT implementation details.
export type OnPeerDataReceived = (peerId: string, rawPayload: string) => Promise<void>;

export class PeerDiscoveryManager {
  private bleManager = new BleManager();
  private scanner: BlePeerScanner;
  private advertiser = new BlePeerAdvertiser();

  private peers = new Map<string, DiscoveredPeer>();
  private scanTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly deviceId: string,
    private readonly role: "civilian" | "responder",
    private readonly onPeerDataReceived: OnPeerDataReceived
  ) {
    this.scanner = new BlePeerScanner(this.bleManager);
    AppState.addEventListener("change", this.handleAppStateChange);
  }

  /** Call once, e.g. from a top-level App.tsx effect, after permissions are granted. */
  async start(): Promise<void> {
    await this.advertiser.startAdvertising(this.deviceId, this.role);
    this.runScanCycle(FOREGROUND_SCAN_INTERVAL_MS);
  }

  stop(): void {
    this.scanner.stopScanning();
    this.advertiser.stopAdvertising();
    if (this.scanTimer) clearInterval(this.scanTimer);
  }

  /** Exposes current peer list, e.g. for the radar plot and status bar. */
  getKnownPeers(): DiscoveredPeer[] {
    return Array.from(this.peers.values());
  }

  private handleAppStateChange = (nextState: AppStateStatus) => {
    // Slow the scan cycle down in the background to conserve battery —
    // directly implements the Performance/Battery requirements in the SRS.
    const interval =
      nextState === "active" ? FOREGROUND_SCAN_INTERVAL_MS : BACKGROUND_SCAN_INTERVAL_MS;
    this.runScanCycle(interval);
  };

  private runScanCycle(intervalMs: number) {
    if (this.scanTimer) clearInterval(this.scanTimer);

    const doOneCycle = () => {
      this.scanner.startScanning(async (device, rssi) => {
        this.recordPeer(device, rssi);
        try {
          const payload = await this.scanner.pullPeerData(device);
          await this.onPeerDataReceived(device.id, payload);
        } catch (err) {
          // Connection drops mid-transfer are expected in a mobile mesh —
          // the peer will simply be retried on the next scan cycle.
          console.warn(`Failed to pull data from peer ${device.id}:`, err);
        }
      });

      // Stop after a short scan window each cycle rather than scanning
      // continuously — bursty scanning is significantly more
      // battery-efficient than continuous scanning on most chipsets.
      setTimeout(() => this.scanner.stopScanning(), 8_000);
    };

    doOneCycle();
    this.scanTimer = setInterval(doOneCycle, intervalMs);
  }

  private recordPeer(device: Device, rssi: number | null) {
    this.peers.set(device.id, {
      deviceId: device.id,
      rssi,
      distanceMeters: rssi !== null ? estimateDistanceMeters(rssi) : null,
      lastSeenAt: Date.now(),
    });
    // In the real app, also upsert this into the local `peers` WatermelonDB
    // table here, so it survives app restarts and feeds the radar plot.
  }

  /** Call whenever the local CRDT state changes, so peers pull fresh data. */
  updateLocalPayload(serializedState: string): void {
    this.advertiser.setLocalPayload(serializedState);
  }
}

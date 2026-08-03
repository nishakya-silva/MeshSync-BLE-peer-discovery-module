/**
 * ble/scanner.ts
 *
 * Central-role logic: scans for nearby MeshSync devices and connects
 * to newly discovered peers to pull their sync payload.
 *
 * Requires: react-native-ble-plx
 *   npm install react-native-ble-plx
 */

import { BleManager, Device, Subscription } from "react-native-ble-plx";
import {
  MESHSYNC_SERVICE_UUID,
  SYNC_DATA_CHARACTERISTIC_UUID,
  FOREGROUND_SCAN_INTERVAL_MS,
} from "./constants";

export type PeerFoundHandler = (device: Device, rssi: number | null) => void;

export class BlePeerScanner {
  private manager: BleManager;
  private isScanning = false;
  private knownPeerIds = new Set<string>();

  constructor(manager: BleManager) {
    this.manager = manager;
  }

  /**
   * Starts continuous scanning for devices advertising the MeshSync
   * service UUID. Filtering by serviceUUID at the OS level (rather than
   * scanning for all BLE devices and filtering in JS) is what keeps
   * battery usage low — see SRS Performance requirements.
   */
  startScanning(onPeerFound: PeerFoundHandler): void {
    if (this.isScanning) return;
    this.isScanning = true;

    this.manager.startDeviceScan(
      [MESHSYNC_SERVICE_UUID],
      { allowDuplicates: false },
      (error, device) => {
        if (error) {
          console.warn("BLE scan error:", error.message);
          // A common cause here is Bluetooth being turned off — surface
          // this to the Home screen status bar (see SRS UR / status states).
          return;
        }
        if (!device) return;

        // Deduplicate rapid repeated adverts from the same device.
        if (this.knownPeerIds.has(device.id)) return;
        this.knownPeerIds.add(device.id);

        onPeerFound(device, device.rssi);
      }
    );
  }

  stopScanning(): void {
    this.manager.stopDeviceScan();
    this.isScanning = false;
  }

  /**
   * Connects to a discovered peer and reads its current sync payload
   * off the SYNC_DATA characteristic. In practice this is called once
   * per newly-discovered peer, then the connection is torn down again
   * to conserve battery (BLE connections held open drain power).
   */
  async pullPeerData(device: Device): Promise<string> {
    const connected = await device.connect();
    await connected.discoverAllServicesAndCharacteristics();

    const characteristic = await connected.readCharacteristicForService(
      MESHSYNC_SERVICE_UUID,
      SYNC_DATA_CHARACTERISTIC_UUID
    );

    await connected.cancelConnection(); // free the radio for other peers

    if (!characteristic.value) {
      throw new Error("Peer returned an empty sync characteristic");
    }
    // value is base64-encoded by ble-plx; decode before handing off
    // to the chunk reassembler.
    return Buffer.from(characteristic.value, "base64").toString("utf-8");
  }
}

/**
 * Estimates rough physical distance from BLE RSSI. This is intentionally
 * approximate — RSSI is noisy and affected by obstacles — and is only
 * used for the Nearby Reports radar plot's distance rings, not for any
 * safety-critical decision.
 */
export function estimateDistanceMeters(rssi: number, txPower = -59): number {
  if (rssi === 0) return -1;
  const ratio = (txPower - rssi) / 20;
  return Math.pow(10, ratio);
}

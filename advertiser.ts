/**
 * ble/advertiser.ts
 *
 * Peripheral-role logic: makes this device discoverable to other
 * MeshSync devices by advertising the shared service UUID, and serves
 * this device's own sync payload when a peer connects and reads it.
 *
 * ANDROID: implemented via react-native-ble-advertiser, which supports
 * both advertising and a basic GATT server.
 *   npm install react-native-ble-advertiser
 *
 * IOS: CoreBluetooth peripheral-mode advertising from JS is not well
 * supported by community libraries at the time of writing. A small
 * native module (Swift, using CBPeripheralManager) is realistically
 * required for full iOS peripheral support. This is flagged as a
 * design constraint / risk in the SRS (Section 3.6) — plan a native
 * module spike early rather than discovering this late.
 */

import BLEAdvertiser from "react-native-ble-advertiser";
import { Platform } from "react-native";
import { MESHSYNC_SERVICE_UUID } from "./constants";

export class BlePeerAdvertiser {
  private isAdvertising = false;

  async startAdvertising(deviceId: string, role: "civilian" | "responder"): Promise<void> {
    if (Platform.OS === "ios") {
      console.warn(
        "iOS peripheral advertising requires a native CBPeripheralManager " +
          "bridge — see ble/advertiser.ts header comment."
      );
      // Fall through: on iOS you would call into your custom native
      // module here instead of BLEAdvertiser, e.g.:
      // NativeModules.MeshSyncPeripheral.startAdvertising(deviceId, role);
      return;
    }

    if (this.isAdvertising) return;

    BLEAdvertiser.setCompanyId(0xffff); // placeholder — register a real one for production

    await BLEAdvertiser.broadcast(MESHSYNC_SERVICE_UUID, [], {
      advertiseMode: BLEAdvertiser.ADVERTISE_MODE_LOW_LATENCY,
      txPowerLevel: BLEAdvertiser.ADVERTISE_TX_POWER_MEDIUM,
      connectable: true,
      includeDeviceName: false, // keep the advert payload small
    });

    this.isAdvertising = true;
  }

  async stopAdvertising(): Promise<void> {
    if (Platform.OS === "ios") return;
    await BLEAdvertiser.stopBroadcast();
    this.isAdvertising = false;
  }

  /**
   * Registers the GATT server characteristic that scanning peers will
   * read from to pull this device's current sync payload. The actual
   * "what bytes to serve" logic lives in the sync engine, which should
   * call setLocalPayload() whenever the local CRDT state changes.
   */
  private currentPayload: string = "";

  setLocalPayload(serializedState: string): void {
    this.currentPayload = serializedState;
    // Push the updated value into the GATT characteristic here via
    // whatever the underlying peripheral library exposes for
    // characteristic value updates (API varies by library/native module).
  }
}

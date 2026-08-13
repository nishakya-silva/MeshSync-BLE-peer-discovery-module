/**
 * ble/advertiser.ts
 *
 * Peripheral-role logic: makes this device discoverable to other
 * MeshSync devices by advertising the shared service UUID, and serves
 * this device's own sync payload when a peer connects and reads it.
 *
 * Uses react-native-multi-ble-peripheral, which is (as of Aug 2026) the
 * only maintained library that implements a real GATT server backed by
 * BluetoothGattServer (Android) / CBPeripheralManager (iOS) behind a
 * single JS API. This replaces react-native-ble-advertiser, which only
 * did broadcast advertising on Android and had no real GATT server to
 * serve characteristic reads from.
 *
 *   npm install react-native-multi-ble-peripheral
 *   cd ios && pod install
 */

import Peripheral, { Permission, Property } from "react-native-multi-ble-peripheral";
import { Buffer } from "buffer";
import {
  MESHSYNC_SERVICE_UUID,
  SYNC_DATA_CHARACTERISTIC_UUID,
} from "./constants";

export class BlePeerAdvertiser {
  private peripheral: Peripheral | null = null;
  private isAdvertising = false;
  private currentPayload = "";
  private ready: Promise<void> | null = null;

  private ensureReady(): Promise<void> {
    if (this.ready) return this.ready;

    this.peripheral = new Peripheral();
    this.ready = new Promise<void>((resolve) => {
      this.peripheral!.on("ready", async () => {
        await this.peripheral!.addService(MESHSYNC_SERVICE_UUID, true);
        await this.peripheral!.addCharacteristic(
          MESHSYNC_SERVICE_UUID,
          SYNC_DATA_CHARACTERISTIC_UUID,
          Property.READ,
          Permission.READABLE
        );
        resolve();
      });
    });
    return this.ready;
  }

  async startAdvertising(deviceId: string, role: "civilian" | "responder"): Promise<void> {
    if (this.isAdvertising) return;

    await this.ensureReady();
    Peripheral.setDeviceName(`MeshSync-${deviceId.slice(0, 8)}`);

    // Push whatever payload is already set (setLocalPayload may have
    // been called before start()) before we start advertising.
    if (this.currentPayload) {
      await this.peripheral!.updateValue(
        MESHSYNC_SERVICE_UUID,
        SYNC_DATA_CHARACTERISTIC_UUID,
        Buffer.from(this.currentPayload, "utf-8")
      );
    }

    await this.peripheral!.startAdvertising();
    this.isAdvertising = true;
  }

  async stopAdvertising(): Promise<void> {
    if (!this.isAdvertising || !this.peripheral) return;
    await this.peripheral.stopAdvertising();
    this.isAdvertising = false;
  }

  /**
   * Registers/updates the GATT characteristic that scanning peers read
   * from to pull this device's current sync payload. Call this whenever
   * the local CRDT state changes.
   */
  async setLocalPayload(serializedState: string): Promise<void> {
    this.currentPayload = serializedState;
    if (!this.peripheral || !this.isAdvertising) return; // applied on next start()
    await this.peripheral.updateValue(
      MESHSYNC_SERVICE_UUID,
      SYNC_DATA_CHARACTERISTIC_UUID,
      Buffer.from(serializedState, "utf-8")
    );
  }
}
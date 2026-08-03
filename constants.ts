/**
 * ble/constants.ts
 *
 * Shared BLE identifiers for the MeshSync peer discovery and sync protocol.
 * Every device in the mesh must use these exact UUIDs to be discoverable
 * by other MeshSync devices (and to ignore unrelated BLE devices nearby).
 */

// Custom 128-bit Service UUID identifying a MeshSync-capable device.
// Generate your own UUID for the real project (uuidgen / npx uuid) — do not
// ship this placeholder to production, it's just illustrative here.
export const MESHSYNC_SERVICE_UUID = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";

// Characteristic used to advertise a short "presence beacon":
// deviceId + role + lastUpdated, kept under 31 bytes to fit in the
// BLE advertisement packet itself (so peers can see basic presence
// without even connecting yet).
export const PRESENCE_CHARACTERISTIC_UUID = "6e400002-b5a3-f393-e0a9-e50e24dcca9e";

// Characteristic used for the actual state exchange once two devices
// have connected (full CRDT payload, chunked — see chunking.ts).
export const SYNC_DATA_CHARACTERISTIC_UUID = "6e400003-b5a3-f393-e0a9-e50e24dcca9e";

// Negotiated BLE GATT MTU ceiling (bytes) — see SRS Section 2.5 / 3.6.
// 512 is the BLE 4.2+ theoretical max; real-world safe default to request.
export const BLE_MTU_MAX_BYTES = 512;
// Reserve a few bytes for the GATT ATT protocol header overhead.
export const BLE_MTU_PAYLOAD_BYTES = BLE_MTU_MAX_BYTES - 3;

// How often (ms) to restart a BLE scan cycle in the foreground.
export const FOREGROUND_SCAN_INTERVAL_MS = 15_000;

// How often (ms) to scan while backgrounded (longer, to save battery —
// see SRS Performance/Battery requirements).
export const BACKGROUND_SCAN_INTERVAL_MS = 60_000;

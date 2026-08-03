# MeshSync BLE Peer Discovery Module

## Architecture Overview

```
                 ┌─────────────────────────────┐
                 │   PeerDiscoveryManager       │  ← app calls start()/stop() here
                 │   (orchestrates both roles)  │
                 └───────────┬──────────┬───────┘
                              │          │
                 ┌────────────▼─┐   ┌────▼─────────────┐
                 │ BlePeerScanner│   │ BlePeerAdvertiser │
                 │  (central)    │   │  (peripheral)     │
                 │  ble-plx      │   │  ble-advertiser    │
                 └───────────────┘   └───────────────────┘
```

Every MeshSync device runs **both** roles at once:
- **Central (scanner):** looks for other MeshSync devices nearby, connects briefly, pulls their data.
- **Peripheral (advertiser):** broadcasts its own presence and serves its own data when a peer connects to *it*.

This is what makes it a true mesh rather than a one-directional broadcast — every device is simultaneously findable and finding.

## Required Packages

```bash
npm install react-native-ble-plx react-native-ble-advertiser
cd ios && pod install
```

## Required Permissions

**Android** (`android/app/src/main/AndroidManifest.xml`):
```xml
<uses-permission android:name="android.permission.BLUETOOTH_SCAN" />
<uses-permission android:name="android.permission.BLUETOOTH_ADVERTISE" />
<uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
<!-- ACCESS_FINE_LOCATION is required by Android for BLE scanning even
     though MeshSync doesn't use it for anything else -- this is an
     Android OS requirement, not a MeshSync design choice, and should
     be explained to users in the permission-request rationale text. -->
```

For background scanning, you'll also need a **Foreground Service** declaration (see SRS "Foreground Service" definition) — this keeps BLE scanning alive when the app isn't in the foreground.

**iOS** (`ios/MeshSync/Info.plist`):
```xml
<key>NSBluetoothAlwaysUsageDescription</key>
<string>MeshSync uses Bluetooth to relay emergency reports to nearby devices when there is no internet connection.</string>
<key>UIBackgroundModes</key>
<array>
  <string>bluetooth-central</string>
  <string>bluetooth-peripheral</string>
</array>
```

## Wiring It Into the App

```ts
// App.tsx (simplified)
import { PeerDiscoveryManager } from "./ble/peerDiscoveryManager";
import { ChunkReassembler } from "./ble/chunking";
import { mergeIncomingReports } from "./sync/crdtEngine"; // your CRDT module

const reassembler = new ChunkReassembler();

const peerDiscovery = new PeerDiscoveryManager(
  myDeviceId,
  myRole, // 'civilian' | 'responder'
  async (peerId, rawPayload) => {
    // rawPayload may be one chunk or a full small payload -- if you're
    // chunking, feed it through reassembler.addChunk() first and only
    // proceed once it returns non-null.
    const reports = JSON.parse(rawPayload);
    await mergeIncomingReports(reports); // hands off to your CRDT logic
  }
);

await peerDiscovery.start();
```

Whenever the local CRDT state changes (a new report created, or a merge completes), call:

```ts
peerDiscovery.updateLocalPayload(JSON.stringify(currentLocalReports));
```

so newly-connecting peers always pull the freshest version.

## Known Implementation Risks (Document These in Your SRS Risk Register)

1. **iOS peripheral advertising is not well supported by `react-native-ble-advertiser`.** A native Swift bridge using `CBPeripheralManager` is realistically required for full two-way discovery on iOS. Budget time for this as a separate spike — it's the single highest-risk technical item in the whole mesh layer.
2. **BLE connection limits.** Most phones can only maintain a handful of simultaneous BLE connections (varies by chipset, often 4-7). The scan-connect-pull-disconnect pattern in `scanner.ts` (rather than holding connections open) is deliberate, to avoid hitting this ceiling in a crowded mesh.
3. **RSSI-based distance is approximate.** `estimateDistanceMeters()` is noisy -- expect ±30-50% error in real conditions. This is acceptable for the radar plot's rough "nearby" visualization, but should never be used for anything safety-critical.
4. **Android 12+ runtime permission changes.** `BLUETOOTH_SCAN` and `BLUETOOTH_ADVERTISE` are runtime-requestable permissions on Android 12+, separate from the older `ACCESS_FINE_LOCATION` requirement on Android 11 and below -- your permission-request flow needs to branch by OS version.

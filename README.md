# Testing the BLE Module in Isolation — Step by Step

## What You'll Need
- Two physical Android phones (Android 8.0+), both with Bluetooth and Location turned on
- A laptop with React Native's environment set up (Node, Android Studio/SDK, a USB cable or both phones on the same Wi-Fi for wireless debugging)
- Both phones need to be within a few meters of each other for the first test

## Step 1 — Scaffold a Throwaway Test Project

Don't build this inside your real MeshSync repo yet — keep it completely separate so nothing about this experiment risks your actual project structure.

```bash
npx react-native init BleTestHarness
cd BleTestHarness
npm install react-native-ble-plx react-native-ble-advertiser
cd ios && pod install && cd ..   # skip this if you're only testing Android for now
```

## Step 2 — Copy In the Module Files

Copy these files (already generated) into `BleTestHarness/ble/`:
- `constants.ts`
- `chunking.ts`
- `scanner.ts`
- `advertiser.ts`
- `peerDiscoveryManager.ts`

Then replace the project's default `App.tsx` with `TestHarness.App.tsx` (rename it to `App.tsx`).

## Step 3 — Add Permissions

Follow the Android permission block from the module's `README.md` — add those lines to `android/app/src/main/AndroidManifest.xml`.

## Step 4 — Build to Both Phones

```bash
# Phone 1 connected via USB:
npx react-native run-android --deviceId=<phone1-id>

# Phone 2 connected via USB (or switch cables):
npx react-native run-android --deviceId=<phone2-id>
```

Use `adb devices` to list connected device IDs if you're not sure of them.

## Step 5 — Run the Test

1. On **both** phones, tap **Start**.
2. Watch the on-screen log. Within roughly 10–20 seconds (based on the scan interval in `constants.ts`), you should see something like:
   ```
   [10:42:01] Starting as device: test-device-a1b2c3
   [10:42:01] Scanning + advertising started.
   [10:42:14] Received data from test-device-d4e5f6: "hello from test-device-d4e5f6"
   ```
3. If **both** phones show a "Received data from ..." line referencing the *other* phone's ID, two-way discovery and data exchange is working — that's the core mesh mechanism validated in isolation.

## Step 6 — Sanity-Check With a Third-Party BLE Scanner (Recommended)

Before trusting your own app's logs, install **nRF Connect for Mobile** (free, by Nordic Semiconductor) on a third device or one of your test phones. Use it to independently scan and confirm:
- Your device actually advertises the `MESHSYNC_SERVICE_UUID` from `constants.ts`
- The advertisement is visible and connectable

This separates "is my BLE code broken" from "is my phone's Bluetooth/OS broken" — genuinely useful for debugging, since BLE issues are often OS/permission-related rather than code bugs.

## What Success at This Stage Actually Proves

- Advertising works on Android
- Scanning and filtering by service UUID works
- A GATT connection can be established and a characteristic read
- Your chunking/reassembly logic round-trips correctly (once you test payloads larger than one MTU)

## What This Test Does NOT Yet Prove

- iOS peripheral advertising (flagged as a known risk — needs separate native-module testing)
- Behavior with 3+ devices simultaneously (multi-hop gossip routing)
- Background-mode scanning reliability (this test only validates foreground use)
- Real-world range and interference (test in an open area vs. a building with walls, since BLE range varies significantly)

## Suggested Order of Escalation

1. Two phones, foreground, same room (this guide) — validates the core mechanism
2. Two phones, foreground, increasing distance — validates real-world range
3. Three phones — validates gossip relay (does phone C receive phone A's data via phone B?)
4. Two phones, one backgrounded — validates background scanning behavior
5. Add iOS once the native peripheral bridge is built

Each stage is a small, isolated experiment — don't try to validate all of this at once, since a failure at stage 3 is much easier to diagnose if stages 1–2 are already confirmed working.

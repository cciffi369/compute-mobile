# COMPUTE Mobile (Android APK)

Open-source Android companion app for the **M-VAVE Black Box** running **[COMPUTE firmware](https://github.com/alexknip-volgastimme/compute-blackbox)** (0.8.0+).

Built with **Capacitor 7**, reusing the official COMPUTE web editor protocol (`web/bluetooth-editor.js`, `web/editor.js`, `web/copilot.js`, etc.) over a native Android BLE GATT bridge — wrapped in a mobile-first UI focused on **Scenes / Stage Mode**, **Tone editing**, **Presets**, **Library & Memory**, and **Advanced Settings**.

> **Important:** Do **NOT** pair or connect the Black Box in your phone's **Bluetooth Settings**! Always connect **directly inside the COMPUTE Mobile app**.

## How to connect

1. Make sure your Black Box is running **COMPUTE firmware (0.8.0+)** *(stock M-VAVE firmware uses Bluetooth audio / a different protocol and is not compatible)*.
2. On the pedal: hold **HOME** → turn **PARA** to **Bluetooth** → press **PARA** → set:
   - **Bluetooth:** `ON`
   - **Mode:** `Device`
3. Open **COMPUTE Mobile** on your Android phone and allow **Nearby devices / Bluetooth** permission.
4. Confirm the top bar says **Waiting for Bluetooth**, tap **Connect**, select **COMPUTE**, and **Confirm / Allow** on the pedal screen.

**Troubleshooting:** If you previously paired the pedal in Android Bluetooth Settings, **Forget** it on your phone AND on the pedal (`Bluetooth → Settings > → Forget pairing`), then reconnect inside the app.

## Download

Get the latest **`COMPUTE-Mobile-v0.2.0.apk`** from the repository's **Releases** page.

*(Note: This APK is signed with a standard debug keystore so it can be sideloaded directly without requiring a private signing key. Android may prompt you to allow installing from unknown sources.)*

## Local scripts

```sh
cd mobile
npm install
npm run cap:sync   # syncs runtime web/ assets (excludes firmware/) + bundles BLE bridge + syncs android/
npm run verify     # checks bundle size, no .bin files, and 100% DOM ID coverage
npm run test:ble   # tests the BLE bridge directly against web/bluetooth-editor.js
```

## Versioning & future releases

To publish a new version:
1. Bump `"version"` in `mobile/package.json` (and `mobile/package-lock.json` via `npm version <x.y.z> --no-git-tag-version`).
2. Bump `versionCode` and `versionName` in `mobile/android/app/build.gradle`.
3. Commit, push to `main`, then push a matching tag (`git tag v0.2.0 && git push origin v0.2.0`). GitHub Actions automatically builds `COMPUTE-Mobile-v0.2.0.apk` and attaches it to the GitHub Release.

## License & credits

Licensed under **GPL-3.0-only**. Based on and compatible with [COMPUTE for M-VAVE Black Box](https://github.com/alexknip-volgastimme/compute-blackbox).

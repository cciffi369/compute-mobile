# COMPUTE Mobile (Android APK)

Capacitor 7 Android app wrapping the existing COMPUTE web editor protocol (`web/bluetooth-editor.js`, `web/editor.js`, `web/copilot.js`, etc.) with a native Android BLE GATT bridge and a mobile-first UI focused on **Scenes / Stage Mode**, **Tone editing**, **Presets**, **Library & Memory**, and all **Advanced Settings**.

> Note: Firmware updates and NOR flash backups stay USB-only because the Black Box firmware restricts those operations to USB. Everything else (Scenes A–D, presets, signal chain, dynamic LLFX controls, Split/Merge, MIDI settings, global settings, tuner, and wireless LLFX/NAM/IR library on supported firmware) works over Bluetooth LE.

## Free APK build on GitHub Actions

1. Push this repo (including `mobile/` and `.github/workflows/build-android-apk.yml`) to GitHub.
2. Open the **Actions** tab → **Build Android APK** → **Run workflow**.
3. When finished, download **COMPUTE-Mobile-debug-apk** from the run's Artifacts and install `COMPUTE-Mobile-debug.apk` on your Android phone.

GitHub Actions is free for public repositories (and includes 2,000 free minutes/month on private repos).

## Local scripts

```sh
cd mobile
npm install
npm run cap:sync   # syncs runtime web/ assets (excludes firmware/) + bundles BLE bridge + syncs android/
npm run verify     # checks bundle size, no .bin files, and 100% DOM ID coverage
npm run test:ble   # tests the BLE bridge directly against web/bluetooth-editor.js
```

If you install JDK 21 and the Android SDK locally later, you can also build & install via USB:

```sh
cd mobile/android
./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

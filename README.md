<p align="center">
  <img src="docs/banner.png" alt="COMPUTE Mobile Editor" width="100%">
</p>

# COMPUTE Mobile

Open-source **Android APK** companion editor for the **M-VAVE Black Box** running **[COMPUTE firmware](https://github.com/alexknip-volgastimme/compute-blackbox)** (0.8.0+).

Edit tones, switch **Scenes A–D**, manage presets & banks, browse the LLFX/NAM/IR library, and access **all advanced pedal & MIDI settings** wirelessly over Bluetooth LE — directly on your Android phone.

> Built with **Capacitor 7** + **[@capacitor-community/bluetooth-le](https://github.com/capacitor-community/bluetooth-le)**, reusing the official COMPUTE web editor protocol (`web/bluetooth-editor.js`, `web/editor.js`, `web/copilot.js`) with a native Android BLE GATT bridge and a thumb-friendly mobile UI.

## Download

Download the latest **`COMPUTE-Mobile-v0.3.0.apk`** from [**Releases**](https://github.com/cciffi369/compute-mobile/releases/latest).

*(Android may ask you to allow installing from unknown sources. This APK is currently signed with a standard debug keystore for direct sideloading.)*

---

## ⚠️ Important: Do NOT pair in Android Bluetooth Settings

**Do NOT connect or pair the Black Box inside your phone's Bluetooth Settings!**  
Always connect **directly inside the COMPUTE Mobile app** — pairing through the OS Bluetooth menu can cause conflicts or fail to expose the editor service properly.

### How to connect
1. Make sure your Black Box is running **COMPUTE firmware (0.8.0+)**. *(Stock M-VAVE firmware uses Bluetooth audio / a different protocol and will not connect to this app.)*
2. On the pedal:
   - Hold **HOME** to open Settings.
   - Turn **PARA** to **Bluetooth** and press **PARA**.
   - Set **Bluetooth → `ON`** and **Mode → `Device`** *(not `Host`)*.
3. Open **COMPUTE Mobile** and allow **Nearby devices / Bluetooth** permission.
4. Make sure the top status bar says **Waiting for Bluetooth**, tap **Connect**, pick **`COMPUTE`**, and **Confirm / Allow** on the pedal screen.

### Troubleshooting
- **Already paired in Android Settings / stuck reconnecting?**
  1. **Forget** `COMPUTE` (or `BlackBox`) in your phone's Bluetooth settings.
  2. On the pedal, go to **Bluetooth → Settings > → Forget pairing**.
  3. Reopen **COMPUTE Mobile** and tap **Connect** inside the app.
- **No `COMPUTE` showing up when scanning?**
  - Verify Bluetooth is **ON** on both the phone and pedal, and pedal mode is set to **`Device`**.
  - On Android 10–11, make sure Location permission / services are enabled for BLE scanning.

---

## Features

- **Offline-first delta updates** — Bundles the official Sound Editor + full Factory Library inside the APK (`3.16 MB`), then downloads only changed SHA-256-verified files from GitHub Pages when online without rebuilding the APK. Incompatible editor updates are automatically skipped so your working copy stays intact. Community Library stays online on demand.
- **Scenes / Stage Mode** — Full-screen 2×2 Scene A–D stomp pads, preset prev/next, and 1-tap Chromatic Tuner.
- **Tone Editor** — Quick active preset bar, hero Scene A–D switcher + BPM, touch-friendly Signal Chain (including Split/Merge parallel routing), dynamic LLFX controls, Noise Gate, and Base Latency / DSP limit.
- **Presets & Banks** — Search, switch, save/save-as, create, rename, color swatches, and `.llp` / `.llb` import & export.
- **Library & Memory Map** — Official / Community catalog, wireless LLFX / NAM / IR transfers (on supported firmware), and interactive storage map.
- **Advanced Settings** — Global Pedal Settings, Performance & Clock, Preset Settings, Preset MIDI Assignments, Global MIDI Commands, Connection / Bluetooth Log, and Diagnostics.

> **USB-only limitations:** Firmware updates and NOR flash backups stay USB-only because the COMPUTE firmware restricts those operations to USB.

---

## Building & Versioning

```sh
cd mobile
npm install
npm run cap:sync   # syncs runtime web/ assets + bundles native BLE bridge + syncs android/
npm run verify     # checks bundle size, no .bin files, and 100% editor.html DOM ID coverage
npm run test:ble   # tests the BLE bridge directly against web/bluetooth-editor.js
```

GitHub Actions (`.github/workflows/build-android-apk.yml`) automatically builds `COMPUTE-Mobile-v<version>.apk` on push to `main` and publishes a GitHub Release when a `v*` tag is pushed.

To bump the version for future updates:
1. Update `"version"` in `mobile/package.json` and `mobile/package-lock.json`.
2. Update `versionCode` and `versionName` in `mobile/android/app/build.gradle`.
3. Push to `main`, then tag & push (e.g. `git tag v0.2.0 && git push origin v0.2.0`).

---

## Credits & License

- **Upstream project:** [COMPUTE for M-VAVE Black Box](https://github.com/alexknip-volgastimme/compute-blackbox) — firmware, BLE GATT editor protocol, and web editor.
- **License:** Distributed under **GPL-3.0-only** — see [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).
- This is an independent community companion app and is not affiliated with M-VAVE.

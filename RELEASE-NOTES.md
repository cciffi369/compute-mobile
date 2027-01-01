First public release of **COMPUTE Mobile** (`v0.1.0`) — an open-source Android companion editor for the **M-VAVE Black Box** running [COMPUTE firmware](https://github.com/alexknip-volgastimme/compute-blackbox) (0.8.0+).

### Highlights
- Native Android BLE GATT bridge (`@capacitor-community/bluetooth-le`) running the official `web/bluetooth-editor.js` protocol directly on Android.
- Thumb-friendly mobile UI prioritizing **Stage / Scene Mode (A–D + Chromatic Tuner)** and **Tone Editing**, while keeping **all Advanced Settings**, Presets/Banks, Library, and Memory Map accessible.
- Forces **Bluetooth** default transport on Android WebView (even when `navigator.requestMIDIAccess` is exposed), with fast low-latency scanning (`scanMode: 2`) and Bluetooth-off enable prompt.
- Tested on a real Android phone + physical M-VAVE Black Box running COMPUTE.

### Important: Connecting to your pedal
- **Do NOT pair or connect in your phone's Bluetooth Settings!** Always connect **inside the COMPUTE Mobile app**.
- On the pedal: hold **HOME** → **Bluetooth** → set **Bluetooth: `ON`** and **Mode: `Device`**.
- Open the app → allow Bluetooth permission → tap **Connect** → select **`COMPUTE`** → **Confirm / Allow** on the pedal screen.
- If previously paired in Android Settings, **Forget** it on your phone and on the pedal (`Bluetooth → Settings > → Forget pairing`), then reconnect inside the app.

### Notes
- Signed with a standard debug keystore for direct sideloading (Android may prompt to allow installing from unknown sources).
- Firmware flashing and NOR flash backups remain USB-only.
- Licensed under **GPL-3.0-only**.

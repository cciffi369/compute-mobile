**COMPUTE Mobile `v0.3.0`** polishes the entire mobile UI and adds 4 practical live/practice features.

### UI Fixes
- Removed the duplicate status dot in the top header.
- Tightened the top header into a compact bar (`COMPUTE [BLE]` on left, `Connect` on right, slim status strip below).
- Made the **Active Preset** bar full-width so preset names no longer get truncated, and moved **Undo** / **Save** into the Scene bar.
- Fixed the empty Signal Chain card to display horizontally (`IN — Connect pedal to edit signal chain — OUT`).
- Replaced the tiny `size=1` mobile dropdown in the **Presets** tab with a **scrollable touch-friendly Preset Cards list** (color dot, preset number, name, active highlight, live search) synced directly with `#live-presets`.
- Unified the **Stage / Scenes** tab styling (rounded dark stomp pads, subtle active glow, removed redundant top-right `EDIT` button).

### New Features
- **Tap Tempo** button next to Master BPM on the Tone tab (averages recent intervals, clamps 30–250 BPM, haptic tick + flash).
- **1-Tap Auto-Reconnect** remembers your last connected Black Box pedal and skips the Android scan dialog on reconnect (with automatic fallback + dedicated **Scan** button to switch pedals).
- **Haptic feedback & Keep Screen Awake** (`FLAG_KEEP_SCREEN_ON` in Android + Web Wake Lock in Stage Mode; subtle vibration on Scene A–D pads, Stage controls, Tap Tempo, and navigation).
- **Collapsible Connection Help Banner** reminding users to connect **inside the app, not in Android Bluetooth Settings** (automatically hidden once connected).

### Notes
- Signed with a standard debug keystore for direct sideloading (updates cleanly over `v0.2.0`).
- Offline-first delta updates and all **89 preloaded Factory Library `.llfx`** packages remain enabled.
- Licensed under **GPL-3.0-only**.

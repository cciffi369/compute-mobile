**COMPUTE Mobile `v0.2.0`** implements the offline-first update architecture discussed with the COMPUTE creator, preloads the full Factory Library, syncs the latest upstream Sound Editor controls (`Smart Gate`, `Cabinet` dialog, `Memory` search & category filter), and adds the new custom **`COMP / UTE`** app icon.

### What's new in `v0.2.0`
- **Offline-first delta updates (no APK rebuild needed):**
  - Bundles a complete SHA-256-verified copy of the official Sound Editor and all **89 Factory Library `.llfx`** packages inside the APK so everything works offline from first launch.
  - When online, checks `offline-index.json`, `offline-editor.json`, and `offline-library.json` on GitHub Pages and downloads **only changed files**.
  - **Compatibility gate:** Validates downloaded editor updates against the mobile shell's required DOM IDs, exports, and optional `mobileCompat.minShell` version before committing — incompatible or failed updates keep the previous working copy automatically.
  - **Factory Library** updates individual `.llfx` packages independently of editor updates. **Community Library** stays online on demand.
  - New **Advanced → App & Offline Updates** card with live status, **Check for updates**, **Reload to apply**, and **Reset to bundled copy**.
- **Custom Android app icon:** New glowing pixel `COMP / UTE` adaptive foreground, square, and round launcher icons on pure black.
- **Synced with latest upstream Sound Editor (`24e3fd2e` / lib `63ce03be`):** Added support for the 7 new DOM elements (`cabinet-dialog`, `cabinet-title`, `gate-export`, `gate-learn`, `memory-category`, `memory-filter-empty`, `memory-search`) and updated import map.

### Connecting to your pedal
- **Do NOT pair or connect in Android Bluetooth Settings!** Always connect **inside the COMPUTE Mobile app**.
- On the pedal: hold **HOME** → **Bluetooth** → set **Bluetooth: `ON`** and **Mode: `Device`**.
- Open the app → allow Bluetooth permission → tap **Connect** → select **`COMPUTE`** → **Confirm / Allow** on the pedal screen.
- If previously paired in Android Settings, **Forget** it on your phone and on the pedal (`Bluetooth → Settings > → Forget pairing`), then reconnect inside the app.

### Notes
- Signed with a standard debug keystore for direct sideloading (updates cleanly over `v0.1.0`).
- Firmware flashing and NOR flash backups remain USB-only.
- Licensed under **GPL-3.0-only**.

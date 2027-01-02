// SPDX-License-Identifier: GPL-3.0-only
// Install native Capacitor BLE and offline SW before loading the editor modules.
import { installCapacitorBluetooth } from "./ble-bridge.bundle.js";
import { initMobileUI } from "./mobile-ui.js";
import { initOfflineUpdater } from "./offline-updater.js";

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./mobile-sw.js", { scope: "./" }).catch(error => {
    console.warn("Offline service worker unavailable:", error?.message || error);
  });
}

try {
  await installCapacitorBluetooth();
} catch (error) {
  console.warn("Native BLE bridge unavailable:", error?.message || error);
}

initMobileUI();
await import("./editor-entry.js?v=lib6-1");

// Android Chromium WebView can expose navigator.requestMIDIAccess, which makes
// editor-page.js default to USB. Force Bluetooth whenever BLE is available.
const transport = document.getElementById("transport");
if (navigator.bluetooth?.requestDevice && transport && transport.value !== "Bluetooth") {
  transport.value = "Bluetooth";
  transport.dispatchEvent(new Event("change"));
}

initOfflineUpdater();

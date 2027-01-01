// SPDX-License-Identifier: GPL-3.0-only
// Install native Capacitor BLE before editor modules inspect navigator.bluetooth.
import { installCapacitorBluetooth } from "./ble-bridge.bundle.js";
import { initMobileUI } from "./mobile-ui.js";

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

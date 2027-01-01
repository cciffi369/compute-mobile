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

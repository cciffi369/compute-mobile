// SPDX-License-Identifier: GPL-3.0-only
// Web Bluetooth shim backed by @capacitor-community/bluetooth-le so the
// unmodified web/bluetooth-editor.js protocol runs natively on Android.

const COMPUTE_SERVICE = "77cc0001-b177-4cb0-9e45-e681bd6a9c01";
const RETRYABLE_AUTH = /auth|bond|encrypt|status\s*(?:5|133|137)\b/i;
export const LAST_PEDAL_KEY = "compute-mobile-last-pedal";

function toDataView(value) {
  if (value instanceof DataView) return value;
  if (value instanceof ArrayBuffer) return new DataView(value);
  if (ArrayBuffer.isView(value)) {
    return new DataView(value.buffer, value.byteOffset, value.byteLength);
  }
  throw new TypeError("Unsupported BLE payload type");
}

function sameUuid(a, b) {
  return String(a || "").toLowerCase() === String(b || "").toLowerCase();
}

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function getSavedPedal(storage = defaultStorage()) {
  try {
    const raw = storage?.getItem(LAST_PEDAL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.deviceId === "string" && parsed.deviceId.trim()) {
      return {
        deviceId: parsed.deviceId.trim(),
        name: typeof parsed.name === "string" && parsed.name.trim() ? parsed.name.trim() : "COMPUTE"
      };
    }
  } catch {
    // Ignore corrupt or unavailable storage.
  }
  return null;
}

function savePedal(storage, device) {
  try {
    storage?.setItem(
      LAST_PEDAL_KEY,
      JSON.stringify({ deviceId: device.deviceId, name: device.name || "COMPUTE" })
    );
  } catch {
    // Quota or storage errors must never block connecting.
  }
}

export function clearSavedPedal(storage = defaultStorage()) {
  try {
    storage?.removeItem(LAST_PEDAL_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export function createCapacitorBluetooth(bleClient, options = {}) {
  const authRetryDelayMs = options.authRetryDelayMs ?? 600;
  const storage = options.storage !== undefined ? options.storage : defaultStorage();
  let initialized = null;
  let forceScan = false;
  let skipSavedNext = false;

  function ensureInitialized() {
    if (!initialized) {
      initialized = Promise.resolve()
        .then(() => bleClient.initialize({ androidNeverForLocation: true }))
        .catch(error => {
          initialized = null;
          throw error;
        });
    }
    return initialized;
  }

  function wrapDevice(raw, { fromSaved = false } = {}) {
    const deviceId = raw.deviceId;
    const disconnectListeners = new Set();
    const activeNotifications = new Set();
    let isConnected = false;
    let disconnectNotified = false;

    function emitDisconnect() {
      if (disconnectNotified) return;
      disconnectNotified = true;
      isConnected = false;
      activeNotifications.clear();
      const event = { target: device };
      for (const fn of [...disconnectListeners]) {
        try {
          fn(event);
        } catch {
          // Listener errors must not break cleanup of remaining listeners.
        }
      }
    }

    const gatt = {
      get connected() {
        return isConnected;
      },
      async connect() {
        disconnectNotified = false;
        try {
          await bleClient.connect(
            deviceId,
            () => {
              emitDisconnect();
            },
            { timeout: 20000 }
          );
        } catch (error) {
          if (fromSaved) {
            skipSavedNext = true;
            throw new Error("Saved pedal unavailable — tap Connect to scan", { cause: error });
          }
          throw error;
        }
        isConnected = true;
        savePedal(storage, { deviceId, name: raw.name || "COMPUTE" });
        return server;
      },
      disconnect() {
        if (!isConnected && disconnectNotified) return;
        const stops = [...activeNotifications].map(key => {
          const [svc, chr] = key.split("|");
          return bleClient.stopNotifications(deviceId, svc, chr).catch(() => {});
        });
        activeNotifications.clear();
        isConnected = false;
        Promise.allSettled(stops)
          .then(() => bleClient.disconnect(deviceId))
          .catch(() => {});
        emitDisconnect();
      }
    };

    const server = {
      device: null,
      get connected() {
        return isConnected;
      },
      disconnect() {
        gatt.disconnect();
      },
      async getPrimaryService(serviceUuid) {
        const services = await bleClient.getServices(deviceId);
        const match = services.find(s => sameUuid(s.uuid, serviceUuid));
        if (!match) {
          throw new Error("Editor service not found");
        }
        return {
          uuid: match.uuid,
          async getCharacteristic(charUuid) {
            const charMatch = (match.characteristics || []).find(c => sameUuid(c.uuid, charUuid));
            if (!charMatch) {
              throw new Error("Editor characteristic not found");
            }
            const listeners = new Set();
            const notifKey = `${match.uuid}|${charMatch.uuid}`;
            let readAttempted = false;

            const props = charMatch.properties || {};
            const io = {
              uuid: charMatch.uuid,
              properties: {
                read: props.read ?? true,
                write: props.write ?? true,
                notify: props.notify ?? true
              },
              async readValue() {
                const isFirstRead = !readAttempted;
                readAttempted = true;
                try {
                  return toDataView(
                    await bleClient.read(deviceId, match.uuid, charMatch.uuid, { timeout: 30000 })
                  );
                } catch (error) {
                  // Android may need a moment to finish bonding/encryption on the first protected read.
                  const message = error?.message || String(error);
                  if (isFirstRead && isConnected && RETRYABLE_AUTH.test(message)) {
                    await wait(authRetryDelayMs);
                    if (!isConnected) throw error;
                    return toDataView(
                      await bleClient.read(deviceId, match.uuid, charMatch.uuid, { timeout: 30000 })
                    );
                  }
                  throw error;
                }
              },
              addEventListener(type, fn) {
                if (type === "characteristicvaluechanged" && typeof fn === "function") {
                  listeners.add(fn);
                }
              },
              removeEventListener(type, fn) {
                if (type === "characteristicvaluechanged") {
                  listeners.delete(fn);
                }
              },
              async startNotifications() {
                await bleClient.startNotifications(
                  deviceId,
                  match.uuid,
                  charMatch.uuid,
                  value => {
                    const dv = toDataView(value);
                    const event = { target: { value: dv } };
                    for (const fn of [...listeners]) {
                      try {
                        fn(event);
                      } catch {
                        // Keep dispatching subsequent BLE notifications.
                      }
                    }
                  },
                  { timeout: 30000 }
                );
                activeNotifications.add(notifKey);
              },
              async stopNotifications() {
                activeNotifications.delete(notifKey);
                await bleClient.stopNotifications(deviceId, match.uuid, charMatch.uuid);
              },
              async writeValueWithResponse(data) {
                const dv = toDataView(data);
                await bleClient.write(deviceId, match.uuid, charMatch.uuid, dv, { timeout: 5000 });
              }
            };
            return io;
          }
        };
      }
    };

    const device = {
      id: deviceId,
      name: raw.name || "COMPUTE",
      gatt,
      addEventListener(type, fn) {
        if (type === "gattserverdisconnected" && typeof fn === "function") {
          disconnectListeners.add(fn);
        }
      },
      removeEventListener(type, fn) {
        if (type === "gattserverdisconnected") {
          disconnectListeners.delete(fn);
        }
      }
    };
    server.device = device;
    return device;
  }

  const control = {
    getSavedPedal: () => getSavedPedal(storage),
    clearSavedPedal: () => clearSavedPedal(storage),
    setForceScan(value = true) {
      forceScan = Boolean(value);
    }
  };

  const api = {
    async requestDevice(requestOptions = {}) {
      await ensureInitialized();
      if (typeof bleClient.isEnabled === "function" && !(await bleClient.isEnabled())) {
        await bleClient.requestEnable?.();
      }
      const skipSaved = forceScan || skipSavedNext;
      forceScan = false;
      skipSavedNext = false;

      if (!skipSaved) {
        const saved = getSavedPedal(storage);
        if (saved) {
          return wrapDevice(saved, { fromSaved: true });
        }
      }

      const optionalServices =
        Array.isArray(requestOptions.optionalServices) && requestOptions.optionalServices.length
          ? requestOptions.optionalServices
          : [COMPUTE_SERVICE];
      const raw = await bleClient.requestDevice({
        namePrefix: "COMPUTE",
        optionalServices,
        scanMode: 2
      });
      if (!raw || !raw.deviceId) {
        throw new Error("No COMPUTE pedal selected");
      }
      return wrapDevice(raw, { fromSaved: false });
    },
    __control: control
  };

  return api;
}

export async function installCapacitorBluetooth() {
  const [{ Capacitor }, { BleClient }] = await Promise.all([
    import("@capacitor/core"),
    import("@capacitor-community/bluetooth-le")
  ]);
  if (!Capacitor.isNativePlatform()) return false;
  const shim = createCapacitorBluetooth(BleClient);
  Object.defineProperty(navigator, "bluetooth", {
    value: shim,
    configurable: true
  });
  globalThis.__computeBleControl = shim.__control;
  return true;
}

// SPDX-License-Identifier: GPL-3.0-only
// Integration test running the REAL web/bluetooth-editor.js handshake,
// MTU-23 fragmentation, op 9 capabilities exchange, editor event notification,
// and disconnect through mobile/src/ble-bridge.js.

import assert from "node:assert/strict";
import { createCapacitorBluetooth } from "../src/ble-bridge.js";
import { connectBluetooth } from "../../web/bluetooth-editor.js";

const SERVICE_UUID = "77cc0001-b177-4cb0-9e45-e681bd6a9c01";
const CHAR_UUID = "77cc0002-b177-4cb0-9e45-e681bd6a9c01";
const IDENTITY_TEXT = "BlackBox_977";

function makePacket(serial, offset, total, chunk) {
  const out = new Uint8Array(6 + chunk.length);
  new DataView(out.buffer).setUint32(0, serial, true);
  out[4] = offset;
  out[5] = total;
  out.set(chunk, 6);
  return new DataView(out.buffer);
}

function makeMockBleClient() {
  let notifyCb = null;
  let disconnectCb = null;
  let authFailedOnce = false;
  let reqBuf = null;
  let reqSerial = 0;
  let reqTotal = 0;
  let reqReceived = 0;
  let statusReads = 0;
  let connected = false;
  let initCalls = 0;
  let disconnectCalls = 0;

  function sendNotification(serial, payload) {
    const step = 14; // MTU 23: 20-byte ATT payload minus 6-byte header
    for (let offset = 0; offset < payload.length; offset += step) {
      const slice = payload.subarray(offset, offset + step);
      notifyCb(makePacket(serial, offset, payload.length, slice));
    }
  }

  function handleBody(serial, body) {
    const op = body[0];
    if (op === 0) {
      // Identity reply: [0, mtu, ...ascii]
      const text = new TextEncoder().encode(IDENTITY_TEXT);
      const reply = new Uint8Array(2 + text.length);
      reply[0] = 0;
      reply[1] = 20; // forces MTU-23 fragmentation (14-byte chunks)
      reply.set(text, 2);
      queueMicrotask(() => sendNotification(serial, reply));
      return;
    }
    if (op === 1) {
      // Link status: first poll pending (0), second poll authorized (1)
      statusReads += 1;
      const decision = statusReads >= 2 ? 1 : 0;
      const reply = new Uint8Array(6);
      reply[0] = 2;
      reply[1] = decision;
      new DataView(reply.buffer).setUint32(2, serial, true);
      queueMicrotask(() => sendNotification(serial, reply));
      return;
    }
    if (op === 9) {
      // Echo 7-byte header + [status=0, cap0..cap6]
      const reply = new Uint8Array(7 + 8);
      reply.set(body.subarray(0, 7), 0);
      reply[7] = 0; // OK
      reply[14] = 0x85; // event v1 + wireless library + page 1
      queueMicrotask(() => sendNotification(serial, reply));
      return;
    }
    throw new Error(`Unexpected op ${op}`);
  }

  return {
    get stats() {
      return { initCalls, statusReads, disconnectCalls, connected };
    },
    emitEditorEvent(token, seq, revision) {
      const payload = new Uint8Array(11);
      const dv = new DataView(payload.buffer);
      payload[0] = 1; // version
      dv.setUint32(1, token, true);
      dv.setUint16(5, seq, true);
      dv.setUint32(7, revision, true);
      notifyCb(makePacket(0, 0, 11, payload));
    },
    async initialize(opts) {
      assert.equal(opts?.androidNeverForLocation, true);
      initCalls += 1;
    },
    async requestDevice(opts) {
      assert.equal(opts?.namePrefix, "COMPUTE");
      assert.ok(opts?.optionalServices?.includes(SERVICE_UUID));
      return { deviceId: "AA:BB:CC:DD:EE:FF", name: "COMPUTE-TEST" };
    },
    async connect(deviceId, onDisconnect) {
      assert.equal(deviceId, "AA:BB:CC:DD:EE:FF");
      disconnectCb = onDisconnect;
      connected = true;
    },
    async disconnect() {
      disconnectCalls += 1;
      connected = false;
      disconnectCb?.("AA:BB:CC:DD:EE:FF");
    },
    async getServices() {
      return [
        {
          uuid: SERVICE_UUID.toUpperCase(),
          characteristics: [
            {
              uuid: CHAR_UUID.toUpperCase(),
              properties: { read: true, write: true, notify: true },
              descriptors: []
            }
          ]
        }
      ];
    },
    async read() {
      if (!authFailedOnce) {
        authFailedOnce = true;
        throw new Error("GATT status 137 authentication required");
      }
      const out = new Uint8Array(6);
      out[0] = 2;
      out[1] = 0; // not yet approved
      new DataView(out.buffer).setUint32(2, 10, true);
      return new DataView(out.buffer);
    },
    async startNotifications(_id, _svc, _chr, cb) {
      notifyCb = cb;
    },
    async stopNotifications() {
      notifyCb = null;
    },
    async write(_id, _svc, _chr, dv) {
      const bytes = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
      const serial = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, true);
      const offset = bytes[4];
      const total = bytes[5];
      if (offset === 0) {
        reqSerial = serial;
        reqTotal = total;
        reqBuf = new Uint8Array(total);
        reqReceived = 0;
      }
      assert.equal(serial, reqSerial);
      assert.equal(total, reqTotal);
      assert.equal(offset, reqReceived);
      reqBuf.set(bytes.subarray(6), offset);
      reqReceived += bytes.length - 6;
      if (reqReceived === reqTotal) {
        handleBody(reqSerial, reqBuf);
      }
    }
  };
}

const mockClient = makeMockBleClient();
const bluetoothShim = createCapacitorBluetooth(mockClient, { authRetryDelayMs: 10 });
Object.defineProperty(globalThis.navigator, "bluetooth", {
  value: bluetoothShim,
  configurable: true
});

let disconnectEvents = 0;
const stages = [];
let initializedDevice = null;

const conn = await connectBluetooth(
  () => {
    disconnectEvents += 1;
  },
  stage => {
    if (stage) stages.push(stage);
  },
  null,
  async ({ device }) => {
    initializedDevice = device;
  }
);

assert.equal(initializedDevice.name, "COMPUTE-TEST");
assert.equal(initializedDevice.id.text, IDENTITY_TEXT);
assert.equal(mockClient.stats.initCalls, 1);

// Exchange op 9 capabilities through real bluetooth-editor.js framing.
const header = Uint8Array.of(9, 11, 0, 0, 0, 0, 0);
const capReply = await conn.link.exchange(header, new Uint8Array(0), 2000);
assert.equal(capReply[0], 0);
assert.equal(capReply[7], 0x85);

// Verify incoming 17-byte editor event notification propagates cleanly.
let receivedEvent = null;
const unsub = conn.watchEvents(ev => {
  receivedEvent = ev;
});
mockClient.emitEditorEvent(0x12345678, 7, 0x0a0b0c0d);
assert.deepEqual(receivedEvent, {
  token: 0x12345678,
  sequence: 7,
  revision: 0x0a0b0c0d
});
unsub();

// Verify clean single disconnect notification.
conn.disconnect("test complete");
await new Promise(resolve => setTimeout(resolve, 10));
assert.equal(disconnectEvents, 1);
assert.equal(conn.link.lost, true);

console.log("OK: ble-bridge passed full bluetooth-editor.js handshake, auth retry, MTU-23 exchange, events, and disconnect.");

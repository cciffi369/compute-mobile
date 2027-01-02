// SPDX-License-Identifier: GPL-3.0-only
// Unit/integration tests for mobile/src/offline-updater.js covering:
// 1. Offline boot fallback
// 2. Factory Library delta download (unchanged files skipped, bad checksum rejected)
// 3. Compatible editor delta update + blob garbage collection
// 4. Incompatible editor update rejection while keeping Factory Library update

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  diffManifestFiles,
  checkEditorCompatibility,
  runDeltaUpdate
} from "../src/offline-updater.js";

const enc = new TextEncoder();
const sha = data => createHash("sha256").update(data).digest("hex");
const shaBytes = async bytes => sha(bytes);

function makeMemoryStorage() {
  const meta = new Map();
  const blobs = new Map();
  return {
    meta,
    blobs,
    async getMeta(name) {
      return meta.has(name) ? structuredClone(meta.get(name)) : null;
    },
    async putMeta(name, value) {
      meta.set(name, structuredClone(value));
    },
    async getBlob(hash) {
      return blobs.get(hash) || null;
    },
    async putBlob(hash, bytes) {
      blobs.set(hash, bytes);
    },
    async listBlobHashes() {
      return new Set(blobs.keys());
    },
    async deleteBlob(hash) {
      blobs.delete(hash);
    }
  };
}

function makeFakeFetch(routes, requestedUrls) {
  return async url => {
    requestedUrls.push(url);
    const clean = url.split("?")[0].replace(/^https:\/\/example\.test\//, "");
    if (!Object.hasOwn(routes, clean)) {
      return { ok: false, status: 404, async arrayBuffer() { return new ArrayBuffer(0); } };
    }
    const payload = routes[clean];
    const bytes = typeof payload === "string" ? enc.encode(payload) : payload;
    return {
      ok: true,
      status: 200,
      async json() { return JSON.parse(new TextDecoder().decode(bytes)); },
      async arrayBuffer() { return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength); }
    };
  };
}

const BASE = "https://example.test/";
const baseShellIds = ["state", "connect", "live-scenes", "live-chain", "cp-scene-0", "memory-map"];

// Safety guard test: diffManifestFiles rejects unsafe paths & shell overwrites.
assert.throws(() => diffManifestFiles({ "../evil.js": sha("x") }));
assert.throws(() => diffManifestFiles({ "index.html": sha("x") }));
assert.throws(() => diffManifestFiles({ "firmware.bin": sha("x") }));
assert.throws(() => diffManifestFiles({ "editor.js": "not-a-hash" }));

// Test 1: Offline boot preserves existing state cleanly.
{
  const storage = makeMemoryStorage();
  const res = await runDeltaUpdate({
    upstreamBase: BASE,
    bundled: { editor: { revision: "a".repeat(64), files: {} }, library: { revision: "b".repeat(64), files: {} }, shellIds: baseShellIds },
    storage,
    fetchFn: async () => { throw new Error("Network offline"); },
    sha256Fn: shaBytes
  });
  assert.equal(res.online, false);
  assert.equal(res.editorStatus, "offline");
  assert.equal(res.libraryStatus, "offline");
}

// Test 2 & 3: Delta Factory Library + compatible Editor update + orphan GC.
{
  const catOld = enc.encode('{"modules":["old"]}');
  const fxSame = enc.encode("same-llfx");
  const fxNew = enc.encode("updated-llfx");
  const fxOldOrphan = enc.encode("orphan-llfx");

  const libManifest = {
    "modules/catalog.json": sha(catOld),
    "modules/same.llfx": sha(fxSame),
    "modules/changed.llfx": sha(fxNew)
  };
  const libManifestBytes = enc.encode(JSON.stringify(libManifest));
  const libRev = sha(libManifestBytes);

  const entryJs = enc.encode('import "./editor-page.js";');
  const bleJs = enc.encode("export const bluetoothHelp='h'; export async function connectBluetooth(){}");
  const edJs = enc.encode('document.getElementById("live-scenes"); $("state");');
  const edPageJs = enc.encode('$("connect");');
  const edManifest = {
    "editor-entry.js": sha(entryJs),
    "bluetooth-editor.js": sha(bleJs),
    "editor.js": sha(edJs),
    "editor-page.js": sha(edPageJs),
    "editor.html": sha("ignored-html")
  };
  const edManifestBytes = enc.encode(JSON.stringify(edManifest));
  const edRev = sha(edManifestBytes);

  const indexBytes = enc.encode(JSON.stringify({ editor: edRev, library: libRev }));

  const requested = [];
  const storage = makeMemoryStorage();
  // Seed an obsolete orphan blob to verify GC cleans it up.
  await storage.putBlob(sha(fxOldOrphan), fxOldOrphan);

  const bundled = {
    shellIds: baseShellIds,
    editor: {
      revision: "1".repeat(64),
      files: {
        "editor-entry.js": sha(entryJs),
        "bluetooth-editor.js": sha(bleJs),
        "editor-page.js": sha(edPageJs)
      }
    },
    library: {
      revision: "2".repeat(64),
      files: {
        "modules/catalog.json": sha(catOld),
        "modules/same.llfx": sha(fxSame)
      }
    }
  };

  const res = await runDeltaUpdate({
    upstreamBase: BASE,
    bundled,
    storage,
    fetchFn: makeFakeFetch({
      "offline-index.json": indexBytes,
      "offline-library.json": libManifestBytes,
      "modules/changed.llfx": fxNew,
      "offline-editor.json": edManifestBytes,
      "editor.js": edJs
    }, requested),
    sha256Fn: shaBytes,
    readBundledFn: async rel => ({ "editor-entry.js": entryJs, "bluetooth-editor.js": bleJs, "editor-page.js": edPageJs }[rel] || null)
  });

  assert.equal(res.libraryStatus, "updated");
  assert.equal(res.libraryDownloaded, 1);
  assert.equal(res.editorStatus, "updated");
  assert.equal(res.editorDownloaded, 1);
  // Unchanged files and editor.html must NOT be downloaded.
  assert.ok(!requested.some(u => u.includes("same.llfx")));
  assert.ok(!requested.some(u => u.includes("editor.html")));
  assert.ok(!requested.some(u => u.includes("bluetooth-editor.js")));
  // Orphan blob should be garbage-collected.
  assert.equal(storage.blobs.has(sha(fxOldOrphan)), false);
  assert.equal(storage.blobs.has(sha(fxNew)), true);
  assert.equal(storage.blobs.has(sha(edJs)), true);
}

// Test 4: Incompatible editor update is rejected while Factory Library still commits.
{
  const catNew = enc.encode('{"modules":["v2"]}');
  const libManifestBytes = enc.encode(JSON.stringify({ "modules/catalog.json": sha(catNew) }));
  const libRev = sha(libManifestBytes);

  const entryJs = enc.encode('import "./editor-page.js";');
  const bleJs = enc.encode("export const bluetoothHelp='h'; export async function connectBluetooth(){}");
  const badEdJs = enc.encode('$("brand-new-missing-id");');
  const edPageJs = enc.encode('$("connect");');
  const edManifestBytes = enc.encode(JSON.stringify({
    "editor-entry.js": sha(entryJs),
    "bluetooth-editor.js": sha(bleJs),
    "editor.js": sha(badEdJs),
    "editor-page.js": sha(edPageJs)
  }));
  const edRev = sha(edManifestBytes);
  const oldEdRev = "3".repeat(64);

  const storage = makeMemoryStorage();
  await storage.putMeta("editor", { revision: oldEdRev, files: { "editor.js": sha("old") } });

  const res = await runDeltaUpdate({
    upstreamBase: BASE,
    bundled: { shellIds: baseShellIds, editor: { revision: oldEdRev, files: {} }, library: { revision: "4".repeat(64), files: {} } },
    storage,
    fetchFn: makeFakeFetch({
      "offline-index.json": JSON.stringify({ editor: edRev, library: libRev }),
      "offline-library.json": libManifestBytes,
      "modules/catalog.json": catNew,
      "offline-editor.json": edManifestBytes,
      "editor-entry.js": entryJs,
      "bluetooth-editor.js": bleJs,
      "editor.js": badEdJs,
      "editor-page.js": edPageJs
    }, []),
    sha256Fn: shaBytes
  });

  assert.equal(res.libraryStatus, "updated");
  assert.equal(res.editorStatus, "incompatible");
  assert.match(res.editorReason, /brand-new-missing-id/);
  assert.equal((await storage.getMeta("editor")).revision, oldEdRev);
  assert.equal((await storage.getMeta("library")).revision, libRev);
}

// Test 5: Checksum mismatch rejects corrupt Factory Library update.
{
  const goodCatalog = enc.encode('{"modules":["good"]}');
  const corruptCatalog = enc.encode('{"modules":["corrupt"]}');
  const libManifestBytes = enc.encode(JSON.stringify({ "modules/catalog.json": sha(goodCatalog) }));
  const libRev = sha(libManifestBytes);

  const storage = makeMemoryStorage();
  const res = await runDeltaUpdate({
    upstreamBase: BASE,
    bundled: { shellIds: baseShellIds, editor: { revision: "a".repeat(64), files: {} }, library: { revision: "b".repeat(64), files: {} } },
    storage,
    fetchFn: makeFakeFetch({
      "offline-index.json": JSON.stringify({ editor: "a".repeat(64), library: libRev }),
      "offline-library.json": libManifestBytes,
      "modules/catalog.json": corruptCatalog
    }, []),
    sha256Fn: shaBytes
  });

  assert.equal(res.libraryStatus, "error");
  assert.match(res.libraryReason, /Checksum mismatch/);
  assert.equal(await storage.getMeta("library"), null);
}

// Test 6: Explicit minShell gate in offline-index.json.
const compat = checkEditorCompatibility({
  shellIds: baseShellIds,
  indexMeta: { mobileCompat: { minShell: 99 } },
  editorFilesContent: {},
  mobileShellVersion: 1
});
assert.equal(compat.compatible, false);
assert.match(compat.reason, /minShell|shell v99/i);

console.log("OK: offline-updater passed offline fallback, delta sync, checksum rejection, orphan GC, and compatibility gate tests.");

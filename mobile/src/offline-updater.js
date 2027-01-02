// SPDX-License-Identifier: GPL-3.0-only
// Offline-first SHA-256 delta updater for the official COMPUTE Sound Editor
// and Factory Library. Keeps the previous working copy whenever an update is
// interrupted, fails checksum verification, or is incompatible with the shell.

export const CACHE_NAME = "compute-mobile-offline-v1";
const META_PREFIX = "/.offline/meta/";
const BLOB_PREFIX = "/.offline/sha256/";

export const SKIP_EDITOR_FILES = new Set([
  "editor.html",
  "demo.html",
  "demo.webmanifest",
  "editor.webmanifest",
  "editor-worker.js",
  "editor-offline.js",
  "install-web-app.js",
  "fonts/IosevkaAile-Regular.woff2",
  "fonts/IosevkaAile-Medium.woff2"
]);

const PROTECTED_SHELL_FILES = new Set([
  "index.html",
  "mobile.css",
  "mobile-ui.js",
  "mobile-boot.js",
  "offline-updater.js",
  "mobile-sw.js",
  "ble-bridge.bundle.js",
  "bundled-offline.json"
]);

const DYNAMIC_IGNORED_IDS = new Set(["route-balance"]);
const ID_PREFIX_BY_FILE = {
  "copilot.js": "cp-",
  "memory.js": "memory-"
};

const VALID_HASH = /^[a-f0-9]{64}$/;
const SAFE_PATH = /^[\w./-]+$/;

export function isValidHash(hash) {
  return typeof hash === "string" && VALID_HASH.test(hash);
}

export function isSafeAssetPath(relPath) {
  if (typeof relPath !== "string" || !SAFE_PATH.test(relPath)) return false;
  if (relPath.includes("..") || relPath.startsWith("/")) return false;
  if (/\.(bin|fwsc)$/i.test(relPath)) return false;
  if (PROTECTED_SHELL_FILES.has(relPath)) return false;
  return true;
}

export function diffManifestFiles(targetFiles, haveMap = {}, cachedHashes = new Set(), skipSet = new Set()) {
  const needed = [];
  for (const [relPath, hash] of Object.entries(targetFiles || {})) {
    if (skipSet.has(relPath)) continue;
    if (!isSafeAssetPath(relPath)) {
      throw new Error(`Unsafe offline resource path: ${relPath}`);
    }
    if (!isValidHash(hash)) {
      throw new Error(`Invalid SHA-256 for ${relPath}`);
    }
    if (haveMap[relPath] === hash) continue;
    if (cachedHashes.has(hash)) continue;
    needed.push([relPath, hash]);
  }
  return needed;
}

export function checkEditorCompatibility({ shellIds, indexMeta = {}, editorFilesContent = {}, mobileShellVersion = 1 }) {
  const minShell = Number(indexMeta?.mobileCompat?.minShell ?? indexMeta?.minMobileShell ?? 0);
  if (Number.isFinite(minShell) && minShell > mobileShellVersion) {
    return {
      compatible: false,
      reason: `Editor requires mobile shell v${minShell} (current v${mobileShellVersion})`
    };
  }

  const idSet = shellIds instanceof Set ? shellIds : new Set(shellIds || []);

  const entrySrc = editorFilesContent["editor-entry.js"];
  if (typeof entrySrc === "string" && !entrySrc.includes("editor-page.js")) {
    return { compatible: false, reason: "editor-entry.js no longer references editor-page.js" };
  }

  const bleSrc = editorFilesContent["bluetooth-editor.js"];
  if (typeof bleSrc === "string") {
    if (!/export\s+(?:async\s+)?function\s+connectBluetooth\b/.test(bleSrc) ||
        !/export\s+const\s+bluetoothHelp\b/.test(bleSrc)) {
      return { compatible: false, reason: "bluetooth-editor.js changed required exports" };
    }
  }

  for (const file of ["editor.js", "editor-page.js", "copilot.js", "preset-banks.js", "memory.js"]) {
    const src = editorFilesContent[file];
    if (typeof src !== "string") continue;
    const prefix = ID_PREFIX_BY_FILE[file] || "";
    const missing = [];
    for (const match of src.matchAll(/(?:\$|getElementById)\("([^"]+)"\)/g)) {
      const raw = match[1];
      const id = prefix && !raw.startsWith(prefix) && !idSet.has(raw) ? prefix + raw : raw;
      if (!idSet.has(id) && !DYNAMIC_IGNORED_IDS.has(id) && !missing.includes(id)) {
        missing.push(id);
      }
    }
    if (missing.length) {
      return {
        compatible: false,
        reason: `${file} requires missing UI ID(s): ${missing.slice(0, 4).join(", ")}`
      };
    }
  }

  return { compatible: true, reason: null };
}

function defaultSha256Hex(bytes) {
  return crypto.subtle.digest("SHA-256", bytes).then(buf =>
    Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, "0")).join("")
  );
}

function contentTypeFor(relPath) {
  if (relPath.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (relPath.endsWith(".css")) return "text/css; charset=utf-8";
  if (relPath.endsWith(".json")) return "application/json; charset=utf-8";
  if (relPath.endsWith(".svg")) return "image/svg+xml";
  if (relPath.endsWith(".png")) return "image/png";
  if (relPath.endsWith(".ico")) return "image/x-icon";
  if (relPath.endsWith(".woff2")) return "font/woff2";
  if (relPath.endsWith(".ttf")) return "font/ttf";
  return "application/octet-stream";
}

function createCacheStorageAdapter(cache) {
  return {
    async getMeta(name) {
      const res = await cache.match(META_PREFIX + name);
      return res ? res.json() : null;
    },
    async putMeta(name, value) {
      await cache.put(
        META_PREFIX + name,
        new Response(JSON.stringify(value), { headers: { "Content-Type": "application/json" } })
      );
    },
    async getBlob(hash) {
      const res = await cache.match(BLOB_PREFIX + hash);
      return res ? new Uint8Array(await res.arrayBuffer()) : null;
    },
    async putBlob(hash, bytes, relPath) {
      await cache.put(
        BLOB_PREFIX + hash,
        new Response(bytes, { headers: { "Content-Type": contentTypeFor(relPath) } })
      );
    },
    async listBlobHashes() {
      const keys = await cache.keys();
      const out = new Set();
      for (const req of keys) {
        const idx = req.url.indexOf(BLOB_PREFIX);
        if (idx >= 0) out.add(req.url.slice(idx + BLOB_PREFIX.length));
      }
      return out;
    },
    async deleteBlob(hash) {
      await cache.delete(BLOB_PREFIX + hash);
    },
    async clearAll() {
      await caches.delete(CACHE_NAME);
    }
  };
}

async function runPool(items, concurrency, fn) {
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const item = items[cursor++];
      await fn(item);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
}

export async function runDeltaUpdate({
  upstreamBase,
  bundled,
  storage,
  fetchFn = fetch,
  sha256Fn = defaultSha256Hex,
  readBundledFn = null,
  onProgress = () => {},
  mobileShellVersion = 1
}) {
  const result = {
    online: false,
    editorStatus: "current",
    editorUpdated: false,
    editorDownloaded: 0,
    editorReason: null,
    editorRevision: null,
    libraryStatus: "current",
    libraryUpdated: false,
    libraryDownloaded: 0,
    libraryReason: null,
    libraryRevision: null
  };

  let index;
  try {
    const res = await fetchFn(`${upstreamBase}offline-index.json?check=${Date.now()}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(15000)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    index = await res.json();
    result.online = true;
  } catch (err) {
    result.editorStatus = "offline";
    result.libraryStatus = "offline";
    result.editorReason = err?.message || "Offline";
    result.libraryReason = err?.message || "Offline";
    return result;
  }

  const cachedHashes = await storage.listBlobHashes();

  async function downloadVerified(relPath, expectedHash) {
    const res = await fetchFn(`${upstreamBase}${relPath}?offline=${expectedHash}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(30000)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${relPath}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    const actual = await sha256Fn(bytes);
    if (actual !== expectedHash) {
      throw new Error(`Checksum mismatch for ${relPath}`);
    }
    return bytes;
  }

  // 1. Factory Library delta update (independent of editor compatibility).
  const activeLib = (await storage.getMeta("library")) || bundled.library || { revision: "", files: {} };
  result.libraryRevision = activeLib.revision || "";
  if (isValidHash(index.library) && index.library !== activeLib.revision) {
    try {
      const manifestBytes = await downloadVerified("offline-library.json", index.library);
      const manifest = JSON.parse(new TextDecoder().decode(manifestBytes));
      if (!manifest["modules/catalog.json"]) {
        throw new Error("Factory Library manifest missing modules/catalog.json");
      }
      const needed = diffManifestFiles(manifest, bundled.library?.files || {}, cachedHashes);
      const downloaded = [];
      let done = 0;
      await runPool(needed, 4, async ([rel, hash]) => {
        const bytes = await downloadVerified(rel, hash);
        await storage.putBlob(hash, bytes, rel);
        cachedHashes.add(hash);
        downloaded.push(rel);
        onProgress({ group: "library", done: ++done, total: needed.length });
      });
      await storage.putMeta("library", { revision: index.library, files: manifest, updatedAt: Date.now() });
      result.libraryRevision = index.library;
      result.libraryUpdated = true;
      result.libraryDownloaded = downloaded.length;
      result.libraryStatus = downloaded.length ? "updated" : "current";
    } catch (err) {
      result.libraryStatus = "error";
      result.libraryReason = err?.message || String(err);
    }
  }

  // 2. Official Sound Editor delta update with shell compatibility gate.
  const activeEd = (await storage.getMeta("editor")) || bundled.editor || { revision: "", files: {} };
  result.editorRevision = activeEd.revision || "";
  if (isValidHash(index.editor) && index.editor !== activeEd.revision) {
    try {
      const manifestBytes = await downloadVerified("offline-editor.json", index.editor);
      const rawManifest = JSON.parse(new TextDecoder().decode(manifestBytes));
      if (!rawManifest["editor.js"] || !rawManifest["editor-page.js"]) {
        throw new Error("Editor manifest missing core runtime files");
      }
      const filteredManifest = {};
      for (const [rel, hash] of Object.entries(rawManifest)) {
        if (!SKIP_EDITOR_FILES.has(rel)) filteredManifest[rel] = hash;
      }

      const needed = diffManifestFiles(filteredManifest, bundled.editor?.files || {}, cachedHashes);
      const newBytes = new Map();
      let done = 0;
      await runPool(needed, 4, async ([rel, hash]) => {
        const bytes = await downloadVerified(rel, hash);
        await storage.putBlob(hash, bytes, rel);
        cachedHashes.add(hash);
        newBytes.set(rel, bytes);
        onProgress({ group: "editor", done: ++done, total: needed.length });
      });

      // Assemble text for core JS modules to verify compatibility before committing.
      const decoder = new TextDecoder();
      const editorFilesContent = {};
      const contractFiles = [
        "editor-entry.js",
        "bluetooth-editor.js",
        "editor.js",
        "editor-page.js",
        "copilot.js",
        "preset-banks.js",
        "memory.js"
      ];
      for (const file of contractFiles) {
        const hash = filteredManifest[file];
        if (!hash) continue;
        let bytes = newBytes.get(file);
        if (!bytes) bytes = await storage.getBlob(hash);
        if (!bytes && readBundledFn && bundled.editor?.files?.[file] === hash) {
          bytes = await readBundledFn(file);
        }
        if (bytes) editorFilesContent[file] = decoder.decode(bytes);
      }

      const compat = checkEditorCompatibility({
        shellIds: bundled.shellIds || [],
        indexMeta: index,
        editorFilesContent,
        mobileShellVersion
      });
      if (!compat.compatible) {
        result.editorStatus = "incompatible";
        result.editorReason = compat.reason;
      } else {
        await storage.putMeta("editor", {
          revision: index.editor,
          files: filteredManifest,
          updatedAt: Date.now()
        });
        result.editorRevision = index.editor;
        result.editorUpdated = true;
        result.editorDownloaded = newBytes.size;
        result.editorStatus = "updated";
      }
    } catch (err) {
      result.editorStatus = "error";
      result.editorReason = err?.message || String(err);
    }
  }

  // Garbage-collect orphaned cached blobs (keep anything referenced by active editor or library).
  const keep = new Set();
  for (const name of ["editor", "library"]) {
    const meta = await storage.getMeta(name);
    if (meta?.files) {
      for (const h of Object.values(meta.files)) keep.add(h);
    }
  }
  for (const h of await storage.listBlobHashes()) {
    if (!keep.has(h)) await storage.deleteBlob(h);
  }

  return result;
}

export function initOfflineUpdater() {
  const $ = id => document.getElementById(id);
  const editorStatusEl = $("m-upd-editor");
  const libraryStatusEl = $("m-upd-library");
  const checkBtn = $("m-upd-check");
  const reloadBtn = $("m-upd-reload");
  const resetBtn = $("m-upd-reset");
  const toastEl = $("m-upd-toast");
  const toastReloadBtn = $("m-upd-toast-reload");
  const toastDismissBtn = $("m-upd-toast-dismiss");

  let busy = false;
  let bundledPromise = null;

  function loadBundled() {
    if (!bundledPromise) {
      bundledPromise = fetch("./bundled-offline.json", { cache: "no-store" }).then(r => r.json());
    }
    return bundledPromise;
  }

  function showReloadPrompt() {
    if (reloadBtn) reloadBtn.hidden = false;
    if (toastEl) toastEl.hidden = false;
  }

  function shortRev(rev) {
    return rev ? rev.slice(0, 8) : "local";
  }

  async function renderInitialStatus() {
    try {
      const bundled = await loadBundled();
      if (typeof caches !== "undefined") {
        const cache = await caches.open(CACHE_NAME);
        const storage = createCacheStorageAdapter(cache);
        const ed = await storage.getMeta("editor");
        const lib = await storage.getMeta("library");
        if (editorStatusEl) {
          editorStatusEl.textContent = ed
            ? `Updated (${shortRev(ed.revision)})`
            : `Bundled (${shortRev(bundled.editor?.revision)})`;
        }
        if (libraryStatusEl) {
          libraryStatusEl.textContent = lib
            ? `Updated (${shortRev(lib.revision)})`
            : `Preloaded (${shortRev(bundled.library?.revision)})`;
        }
      }
    } catch {
      // Leave default text in place.
    }
  }

  async function checkNow() {
    if (busy || typeof caches === "undefined") return;
    busy = true;
    if (checkBtn) checkBtn.disabled = true;
    if (editorStatusEl) editorStatusEl.textContent = "Checking…";
    if (libraryStatusEl) libraryStatusEl.textContent = "Checking…";
    try {
      const bundled = await loadBundled();
      const cache = await caches.open(CACHE_NAME);
      const storage = createCacheStorageAdapter(cache);
      const res = await runDeltaUpdate({
        upstreamBase: bundled.upstreamBase,
        bundled,
        storage,
        readBundledFn: async rel => {
          const r = await fetch(`./${rel}`, { cache: "no-store" });
          return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
        },
        onProgress: ({ group, done, total }) => {
          const el = group === "library" ? libraryStatusEl : editorStatusEl;
          if (el) el.textContent = `Downloading ${done}/${total}…`;
        }
      });

      if (editorStatusEl) {
        if (res.editorStatus === "offline") {
          editorStatusEl.textContent = `Offline · using ${shortRev(res.editorRevision)}`;
        } else if (res.editorStatus === "updated") {
          editorStatusEl.textContent = `Update ready (${res.editorDownloaded} file${res.editorDownloaded === 1 ? "" : "s"}) — reload`;
          showReloadPrompt();
        } else if (res.editorStatus === "incompatible") {
          editorStatusEl.textContent = `Kept working copy (update incompatible: ${res.editorReason})`;
        } else if (res.editorStatus === "error") {
          editorStatusEl.textContent = `Kept working copy (${res.editorReason})`;
        } else {
          editorStatusEl.textContent = `Up to date (${shortRev(res.editorRevision)})`;
        }
      }

      if (libraryStatusEl) {
        if (res.libraryStatus === "offline") {
          libraryStatusEl.textContent = `Offline · using ${shortRev(res.libraryRevision)}`;
        } else if (res.libraryStatus === "updated") {
          libraryStatusEl.textContent = `Updated (${res.libraryDownloaded} file${res.libraryDownloaded === 1 ? "" : "s"})`;
          window.dispatchEvent(new Event("compute-library-updated"));
        } else if (res.libraryStatus === "error") {
          libraryStatusEl.textContent = `Kept working copy (${res.libraryReason})`;
        } else {
          libraryStatusEl.textContent = `Up to date (${shortRev(res.libraryRevision)})`;
        }
      }
    } catch (err) {
      if (editorStatusEl) editorStatusEl.textContent = `Kept working copy (${err?.message || "error"})`;
      if (libraryStatusEl) libraryStatusEl.textContent = "Kept working copy";
    } finally {
      busy = false;
      if (checkBtn) checkBtn.disabled = false;
    }
  }

  async function resetToBundled() {
    if (typeof caches !== "undefined") {
      await caches.delete(CACHE_NAME);
    }
    location.reload();
  }

  checkBtn?.addEventListener("click", checkNow);
  reloadBtn?.addEventListener("click", () => location.reload());
  toastReloadBtn?.addEventListener("click", () => location.reload());
  toastDismissBtn?.addEventListener("click", () => { if (toastEl) toastEl.hidden = true; });
  resetBtn?.addEventListener("click", resetToBundled);

  renderInitialStatus();
  // Check in background after startup without blocking offline boot.
  setTimeout(checkNow, 1500);
}

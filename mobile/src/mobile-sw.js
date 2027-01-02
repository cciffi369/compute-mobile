// SPDX-License-Identifier: GPL-3.0-only
// Serves committed offline delta updates for the official Sound Editor and
// Factory Library while keeping the APK's bundled baseline as fallback and
// leaving cross-origin Community Library requests online on demand.

const CACHE_NAME = "compute-mobile-offline-v1";
const META_PREFIX = "/.offline/meta/";
const BLOB_PREFIX = "/.offline/sha256/";

const SHELL_FILES = new Set([
  "index.html",
  "mobile.css",
  "mobile-ui.js",
  "mobile-boot.js",
  "offline-updater.js",
  "mobile-sw.js",
  "ble-bridge.bundle.js",
  "bundled-offline.json"
]);

const isLibraryPath = path => /^(modules|compat|basic)\//.test(path);

// Pin the committed editor manifest per client session so an active BLE edit
// never mixes old and new JS modules mid-flight.
const editorPins = new Map();

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(self.clients.claim());
});

async function readMeta(cache, name) {
  const res = await cache.match(META_PREFIX + name);
  return res ? res.json() : null;
}

async function getPinnedEditor(cache, clientId, refresh) {
  if (!clientId) return readMeta(cache, "editor");
  if (!refresh && editorPins.has(clientId)) return editorPins.get(clientId);
  const meta = await readMeta(cache, "editor");
  editorPins.set(clientId, meta);
  return meta;
}

async function serveRequest(event, relPath, reqUrl) {
  const cache = await caches.open(CACHE_NAME);
  const isNav = event.request.mode === "navigate";
  const clientId = isNav ? event.resultingClientId : event.clientId;

  if (isNav) {
    // Capture the latest committed editor manifest for the new page load.
    await getPinnedEditor(cache, clientId, true);
    return fetch(event.request);
  }

  let hash = null;
  if (isLibraryPath(relPath)) {
    const lib = await readMeta(cache, "library");
    hash = lib?.files?.[relPath] || null;
    const requested = reqUrl.searchParams.get("sha256");
    if (hash && requested && requested !== hash) {
      // Fall back to bundled file (or fail naturally) rather than returning the wrong image.
      return fetch(event.request);
    }
  } else {
    const ed = await getPinnedEditor(cache, clientId, false);
    hash = ed?.files?.[relPath] || null;
  }

  if (hash) {
    const hit = await cache.match(BLOB_PREFIX + hash);
    if (hit) return hit;
  }
  return fetch(event.request);
}

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const target = new URL(req.url);
  // Never intercept cross-origin requests (Community Library, TONE3000, GitHub Pages).
  if (target.origin !== self.location.origin) return;

  const relPath = target.pathname.replace(/^\/+/, "");
  if (SHELL_FILES.has(relPath)) return;
  if (req.mode !== "navigate" && !isLibraryPath(relPath) && !/\.(js|css|svg|ico|png|woff2|ttf|json)$/.test(relPath)) {
    return;
  }

  event.respondWith(serveRequest(event, relPath, target));
});

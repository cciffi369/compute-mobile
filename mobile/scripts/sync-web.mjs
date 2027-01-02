// SPDX-License-Identifier: GPL-3.0-only
// Syncs the official COMPUTE Sound Editor + Factory Library from GitHub Pages
// (verified via SHA-256 offline manifests, cached locally in .upstream-cache/),
// bundles the native Capacitor BLE bridge, and writes bundled-offline.json.

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(mobileDir, "..");
const webDir = path.join(repoRoot, "web");
const srcDir = path.join(mobileDir, "src");
const outDir = path.join(mobileDir, "www");
const cacheDir = path.join(mobileDir, ".upstream-cache");

const UPSTREAM_BASE = "https://alexknip-volgastimme.github.io/compute-blackbox/";
const LOCAL_ONLY = process.argv.includes("--local-only");

const SKIP_EDITOR_FILES = new Set([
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

const STATIC_FALLBACK_FILES = [
  "compute.css",
  "editor.css",
  "copilot.css",
  "installer.css",
  "installer-matrix.png",
  "tone3000.svg",
  "NOTICE.txt",
  "LICENSE.txt"
];

const FONT_FALLBACK_FILES = [
  "VT323-Regular.woff2",
  "VT323-Regular.ttf",
  "IosevkaAile-Regular-editor.woff2",
  "IosevkaAile-Medium-editor.woff2",
  "Silkscreen-Regular.ttf"
];

const SHELL_FILES = [
  "index.html",
  "mobile.css",
  "mobile-ui.js",
  "mobile-boot.js",
  "offline-updater.js",
  "mobile-sw.js"
];

const sha256 = buf => createHash("sha256").update(buf).digest("hex");
const validHash = h => typeof h === "string" && /^[a-f0-9]{64}$/.test(h);
const safeRel = p => typeof p === "string" && /^[\w./-]+$/.test(p) && !p.includes("..") && !p.startsWith("/");

function writeFileEnsure(target, bytes) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, bytes);
}

async function fetchUpstreamBlob(relPath, expectedHash) {
  if (!safeRel(relPath) || !validHash(expectedHash)) {
    throw new Error(`Invalid upstream entry: ${relPath} (${expectedHash})`);
  }
  const cachePath = path.join(cacheDir, expectedHash);
  if (fs.existsSync(cachePath)) {
    const cached = fs.readFileSync(cachePath);
    if (sha256(cached) === expectedHash) return cached;
  }
  const url = `${UPSTREAM_BASE}${relPath}?offline=${expectedHash}`;
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${relPath}`);
      const bytes = Buffer.from(await res.arrayBuffer());
      const actual = sha256(bytes);
      if (actual !== expectedHash) {
        throw new Error(`SHA-256 mismatch for ${relPath}: expected ${expectedHash}, got ${actual}`);
      }
      writeFileEnsure(cachePath, bytes);
      return bytes;
    } catch (err) {
      lastErr = err;
      if (attempt < 2) await new Promise(r => setTimeout(r, 500 * (attempt + 1)));
    }
  }
  throw lastErr;
}

async function runPool(items, concurrency, fn) {
  let index = 0;
  async function worker() {
    while (index < items.length) {
      const i = index++;
      await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
}

function copyRecursive(from, to) {
  const stat = fs.statSync(from);
  if (stat.isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const entry of fs.readdirSync(from)) {
      copyRecursive(path.join(from, entry), path.join(to, entry));
    }
    return;
  }
  writeFileEnsure(to, fs.readFileSync(from));
}

function dirStats(dir) {
  let files = 0;
  let bytes = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = dirStats(full);
      files += sub.files;
      bytes += sub.bytes;
    } else {
      files += 1;
      bytes += fs.statSync(full).size;
    }
  }
  return { files, bytes };
}

function copyLocalFallback() {
  for (const entry of fs.readdirSync(webDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (!entry.name.endsWith(".js") || SKIP_EDITOR_FILES.has(entry.name)) continue;
    writeFileEnsure(path.join(outDir, entry.name), fs.readFileSync(path.join(webDir, entry.name)));
  }
  for (const name of STATIC_FALLBACK_FILES) {
    const from = path.join(webDir, name);
    if (fs.existsSync(from)) writeFileEnsure(path.join(outDir, name), fs.readFileSync(from));
  }
  for (const font of FONT_FALLBACK_FILES) {
    const from = path.join(webDir, "fonts", font);
    if (fs.existsSync(from)) writeFileEnsure(path.join(outDir, "fonts", font), fs.readFileSync(from));
  }
  for (const sub of ["icons", "modules", "compat"]) {
    const from = path.join(webDir, sub);
    if (fs.existsSync(from)) copyRecursive(from, path.join(outDir, sub));
  }
}

const pkg = JSON.parse(fs.readFileSync(path.join(mobileDir, "package.json"), "utf8"));
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

// Always lay down local web/ baseline first so local-only static files (e.g.
// installer.css, NOTICE.txt, LICENSE.txt, VT323.ttf) are guaranteed present.
copyLocalFallback();

let bundledEditor = { revision: "", files: {} };
let bundledLibrary = { revision: "", files: {} };
let sourceLabel = "local ../web fallback";

if (!LOCAL_ONLY) {
  try {
    const idxRes = await fetch(`${UPSTREAM_BASE}offline-index.json?check=${Date.now()}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(15000)
    });
    if (!idxRes.ok) throw new Error(`HTTP ${idxRes.status} for offline-index.json`);
    const index = await idxRes.json();

    const [editorManifestBytes, libraryManifestBytes] = await Promise.all([
      fetchUpstreamBlob("offline-editor.json", index.editor),
      fetchUpstreamBlob("offline-library.json", index.library)
    ]);
    const editorManifest = JSON.parse(editorManifestBytes.toString("utf8"));
    const libraryManifest = JSON.parse(libraryManifestBytes.toString("utf8"));

    const editorEntries = Object.entries(editorManifest).filter(([p]) => !SKIP_EDITOR_FILES.has(p));
    const libraryEntries = Object.entries(libraryManifest);

    await runPool(editorEntries, 6, async ([rel, hash]) => {
      const bytes = await fetchUpstreamBlob(rel, hash);
      writeFileEnsure(path.join(outDir, rel), bytes);
      bundledEditor.files[rel] = hash;
    });
    bundledEditor.revision = index.editor;

    await runPool(libraryEntries, 8, async ([rel, hash]) => {
      const bytes = await fetchUpstreamBlob(rel, hash);
      writeFileEnsure(path.join(outDir, rel), bytes);
      bundledLibrary.files[rel] = hash;
    });
    bundledLibrary.revision = index.library;

    sourceLabel = `upstream (${index.editor.slice(0, 8)} / lib ${index.library.slice(0, 8)})`;
  } catch (err) {
    console.warn(`Upstream preload failed (${err.message}); using local ../web fallback.`);
    bundledEditor = { revision: "", files: {} };
    bundledLibrary = { revision: "", files: {} };
  }
}

// Compute local baseline hashes if upstream was skipped/unavailable.
if (!Object.keys(bundledEditor.files).length) {
  for (const entry of fs.readdirSync(outDir, { withFileTypes: true })) {
    if (entry.isFile() && /\.(js|css|svg)$/.test(entry.name)) {
      bundledEditor.files[entry.name] = sha256(fs.readFileSync(path.join(outDir, entry.name)));
    }
  }
}

// Copy mobile shell files (never overwritten by upstream).
for (const name of SHELL_FILES) {
  writeFileEnsure(path.join(outDir, name), fs.readFileSync(path.join(srcDir, name)));
}

// Bundle native Capacitor BLE shim so browser ES modules can import it directly.
await build({
  entryPoints: [path.join(srcDir, "ble-bridge.js")],
  outfile: path.join(outDir, "ble-bridge.bundle.js"),
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  logLevel: "warning"
});

// Record exact shell DOM ID contract so runtime updater can reject incompatible editor updates.
const shellHtml = fs.readFileSync(path.join(srcDir, "index.html"), "utf8");
const shellIds = [...new Set([...shellHtml.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]))].sort();

writeFileEnsure(
  path.join(outDir, "bundled-offline.json"),
  JSON.stringify({
    upstreamBase: UPSTREAM_BASE,
    appVersion: pkg.version,
    editor: bundledEditor,
    library: bundledLibrary,
    shellIds
  })
);

const { files, bytes } = dirStats(outDir);
console.log(
  `Synced mobile/www from ${sourceLabel}: ${files} files, ${(bytes / (1024 * 1024)).toFixed(2)} MB`
);

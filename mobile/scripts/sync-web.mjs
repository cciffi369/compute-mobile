// SPDX-License-Identifier: GPL-3.0-only
// Copies runtime web editor assets (excluding firmware images & .bin files)
// into mobile/www/ and bundles the native Capacitor BLE bridge.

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

const EXCLUDED_JS = new Set([
  "editor-worker.js",
  "editor-offline.js",
  "install-web-app.js"
]);

const STATIC_FILES = [
  "compute.css",
  "editor.css",
  "copilot.css",
  "installer.css",
  "installer-matrix.png",
  "tone3000.svg",
  "NOTICE.txt",
  "LICENSE.txt"
];

const FONT_FILES = [
  "VT323-Regular.woff2",
  "VT323-Regular.ttf",
  "IosevkaAile-Regular-editor.woff2",
  "IosevkaAile-Medium-editor.woff2",
  "Silkscreen-Regular.ttf"
];

const COPY_DIRS = ["icons", "modules", "compat"];

function copyRecursive(from, to) {
  const stat = fs.statSync(from);
  if (stat.isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const entry of fs.readdirSync(from)) {
      copyRecursive(path.join(from, entry), path.join(to, entry));
    }
    return;
  }
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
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

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

// 1. Copy runtime JS modules from web/
for (const entry of fs.readdirSync(webDir, { withFileTypes: true })) {
  if (!entry.isFile()) continue;
  if (!entry.name.endsWith(".js") || EXCLUDED_JS.has(entry.name)) continue;
  fs.copyFileSync(path.join(webDir, entry.name), path.join(outDir, entry.name));
}

// 2. Copy required CSS, icons, license notices, and SVG assets
for (const name of STATIC_FILES) {
  const from = path.join(webDir, name);
  if (fs.existsSync(from)) {
    fs.copyFileSync(from, path.join(outDir, name));
  }
}

// 3. Copy compact font set (omits 3.4 MB full Iosevka fallbacks)
fs.mkdirSync(path.join(outDir, "fonts"), { recursive: true });
for (const font of FONT_FILES) {
  const from = path.join(webDir, "fonts", font);
  if (fs.existsSync(from)) {
    fs.copyFileSync(from, path.join(outDir, "fonts", font));
  }
}

// 4. Copy icons and active LLFX catalog/controls/built-in IRs
for (const sub of COPY_DIRS) {
  const from = path.join(webDir, sub);
  if (fs.existsSync(from)) {
    copyRecursive(from, path.join(outDir, sub));
  }
}

// 5. Copy mobile shell files
for (const name of ["index.html", "mobile.css", "mobile-ui.js", "mobile-boot.js"]) {
  fs.copyFileSync(path.join(srcDir, name), path.join(outDir, name));
}

// 6. Bundle native Capacitor BLE shim so browser ES modules can import it directly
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

const { files, bytes } = dirStats(outDir);
console.log(`Synced mobile/www: ${files} files, ${(bytes / (1024 * 1024)).toFixed(2)} MB`);

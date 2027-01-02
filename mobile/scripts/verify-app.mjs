// SPDX-License-Identifier: GPL-3.0-only
// Verifies mobile/www/ asset bounds, bundled offline manifest, preloaded
// Factory Library .llfx SHA-256 checksums, and 100% DOM ID coverage.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(mobileDir, "..");
const webDir = path.join(repoRoot, "web");
const wwwDir = path.join(mobileDir, "www");

const sha256 = buf => createHash("sha256").update(buf).digest("hex");

assert.ok(fs.existsSync(wwwDir), "mobile/www/ missing — run npm run build first");

let totalBytes = 0;
const badFiles = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      assert.notEqual(entry.name, "firmware", "firmware/ must not be bundled into mobile/www/");
      walk(full);
    } else {
      totalBytes += fs.statSync(full).size;
      if (entry.name.endsWith(".bin")) {
        badFiles.push(path.relative(wwwDir, full));
      }
    }
  }
}
walk(wwwDir);

assert.equal(badFiles.length, 0, `Unexpected .bin files in mobile/www/: ${badFiles.join(", ")}`);
const mb = totalBytes / (1024 * 1024);
assert.ok(mb < 10, `mobile/www/ too large: ${mb.toFixed(2)} MB (limit 10.00 MB)`);

// Verify bundled-offline.json exists and has valid structure.
const bundledPath = path.join(wwwDir, "bundled-offline.json");
assert.ok(fs.existsSync(bundledPath), "bundled-offline.json missing");
const bundled = JSON.parse(fs.readFileSync(bundledPath, "utf8"));
assert.ok(bundled.upstreamBase?.startsWith("https://"), "Invalid upstreamBase");
assert.ok(Array.isArray(bundled.shellIds) && bundled.shellIds.length > 200, "shellIds incomplete");

// Verify preloaded Factory Library .llfx packages if catalog came from upstream offline manifest.
let verifiedLlfx = 0;
if (bundled.library?.revision) {
  const catalogPath = path.join(wwwDir, "modules", "catalog.json");
  assert.ok(fs.existsSync(catalogPath), "modules/catalog.json missing");
  const catalog = JSON.parse(fs.readFileSync(catalogPath, "utf8"));
  for (const row of catalog.modules || []) {
    const filePath = path.join(wwwDir, "modules", row.file);
    assert.ok(fs.existsSync(filePath), `Missing preloaded LLFX: modules/${row.file}`);
    const actual = sha256(fs.readFileSync(filePath));
    assert.equal(actual, row.sha256, `SHA-256 mismatch for preloaded LLFX: modules/${row.file}`);
    verifiedLlfx += 1;
  }
}

const mobileHtml = fs.readFileSync(path.join(wwwDir, "index.html"), "utf8");
const mobileIds = new Set([...mobileHtml.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));

// Check 100% of IDs from web/editor.html exist in mobile/www/index.html.
const editorHtml = fs.readFileSync(path.join(webDir, "editor.html"), "utf8");
const requiredIds = new Set([...editorHtml.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));

const missingFromEditorHtml = [...requiredIds].filter(id => !mobileIds.has(id)).sort();
assert.equal(
  missingFromEditorHtml.length,
  0,
  `Missing IDs from web/editor.html: ${missingFromEditorHtml.join(", ")}`
);

// Also check dynamic $("id") / getElementById("id") references in core editor JS modules.
const jsChecks = [
  { file: "editor.js", prefix: "" },
  { file: "editor-page.js", prefix: "" },
  { file: "copilot.js", prefix: "cp-" },
  { file: "preset-banks.js", prefix: "" },
  { file: "memory.js", prefix: "memory-" }
];

const ignoredDynamic = new Set(["route-balance", "memory-view"]);

for (const { file, prefix } of jsChecks) {
  const srcPath = fs.existsSync(path.join(wwwDir, file))
    ? path.join(wwwDir, file)
    : path.join(webDir, file);
  const src = fs.readFileSync(srcPath, "utf8");
  const refs = new Set();
  for (const m of src.matchAll(/(?:\$|getElementById)\("([^"]+)"\)/g)) {
    const raw = m[1];
    const id = prefix && !raw.startsWith(prefix) && !mobileIds.has(raw) ? prefix + raw : raw;
    refs.add(id);
  }
  const missing = [...refs].filter(id => !mobileIds.has(id) && !ignoredDynamic.has(id)).sort();
  assert.equal(missing.length, 0, `Missing DOM IDs referenced by ${path.relative(repoRoot, srcPath)}: ${missing.join(", ")}`);
}

// Verify bundled BLE bridge and offline SW/updater exist.
for (const required of ["ble-bridge.bundle.js", "offline-updater.js", "mobile-sw.js"]) {
  assert.ok(fs.existsSync(path.join(wwwDir, required)), `${required} missing`);
}

console.log(
  `OK: mobile/www is ${mb.toFixed(2)} MB, 0 .bin files, ${requiredIds.size}/${requiredIds.size} editor.html IDs, ${verifiedLlfx} verified Factory LLFX.`
);

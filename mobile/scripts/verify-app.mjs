// SPDX-License-Identifier: GPL-3.0-only
// Verifies mobile/www/ asset bounds and 100% DOM ID coverage against web/editor.html.

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(mobileDir, "..");
const webDir = path.join(repoRoot, "web");
const wwwDir = path.join(mobileDir, "www");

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
assert.ok(mb < 6, `mobile/www/ too large: ${mb.toFixed(2)} MB (limit 6.00 MB)`);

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

const ignoredDynamic = new Set([
  "route-balance", // created dynamically inside editor.js
  "memory-view"    // checked with prefix
]);

for (const { file, prefix } of jsChecks) {
  const src = fs.readFileSync(path.join(webDir, file), "utf8");
  const refs = new Set();
  for (const m of src.matchAll(/(?:\$|getElementById)\("([^"]+)"\)/g)) {
    const raw = m[1];
    const id = prefix && !raw.startsWith(prefix) && !mobileIds.has(raw) ? prefix + raw : raw;
    refs.add(id);
  }
  const missing = [...refs].filter(id => !mobileIds.has(id) && !ignoredDynamic.has(id)).sort();
  assert.equal(missing.length, 0, `Missing DOM IDs referenced by web/${file}: ${missing.join(", ")}`);
}

// Verify bundled BLE bridge exists.
assert.ok(fs.existsSync(path.join(wwwDir, "ble-bridge.bundle.js")), "ble-bridge.bundle.js missing");

console.log(
  `OK: mobile/www is ${mb.toFixed(2)} MB, 0 .bin files, ${requiredIds.size}/${requiredIds.size} editor.html IDs present.`
);

/**
 * Fast esbuild Chrome MV3 extension bundler for Open Translate.
 * - Bundles background/service-worker, content/guard, content/main, content/rule-picker,
 *   options/options, popup/popup, and sidepanel/sidepanel into `dist/`
 * - Shrinks `dist/manifest.json` `web_accessible_resources` from 35+ internal modules down to 3 entries
 * - Zero runtime third-party dependencies; supports `--dev` and `--watch`
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");

const args = new Set(process.argv.slice(2));
const isDev = args.has("--dev");
const isWatch = args.has("--watch");

function resolveEntry(baseNoExt) {
  for (const ext of [".ts", ".js"]) {
    const candidate = path.join(ROOT, `${baseNoExt}${ext}`);
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`Missing entry point: ${baseNoExt}.{ts,js}`);
}

const STATIC_COPY_LIST = [
  "icons",
  "rules/local_llm_cors.json",
  "content/styles.css",
  "shared/ui-base.css",
  "options/options.html",
  "options/options.css",
  "popup/popup.html",
  "popup/popup.css",
  "sidepanel/sidepanel.html",
  "sidepanel/sidepanel.css",
];

function copyRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

function writeDistManifest() {
  const raw = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  // Tighten web_accessible_resources in bundled dist/: only the dynamic main/picker entrypoints + CSS
  raw.web_accessible_resources = [
    {
      matches: ["<all_urls>", "file:///*"],
      resources: [
        "content/main.js",
        "content/rule-picker.js",
        "content/styles.css",
      ],
    },
  ];
  fs.writeFileSync(path.join(DIST, "manifest.json"), JSON.stringify(raw, null, 2) + "\n", "utf8");
}

function copyStaticAssets() {
  for (const rel of STATIC_COPY_LIST) {
    copyRecursive(path.join(ROOT, rel), path.join(DIST, rel));
  }
  writeDistManifest();
}

function dirSizeBytes(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    total += entry.isDirectory() ? dirSizeBytes(full) : fs.statSync(full).size;
  }
  return total;
}

const commonOpts = {
  bundle: true,
  target: ["chrome120"],
  minify: !isDev,
  sourcemap: isDev ? "inline" : false,
  logLevel: "info",
  charset: "utf8",
  legalComments: "none",
};

const esmBuildConfig = {
  ...commonOpts,
  format: "esm",
  entryPoints: {
    "background/service-worker": resolveEntry("background/service-worker"),
    "content/main": resolveEntry("content/main"),
    "content/rule-picker": resolveEntry("content/rule-picker"),
    "options/options": resolveEntry("options/options"),
    "popup/popup": resolveEntry("popup/popup"),
    "sidepanel/sidepanel": resolveEntry("sidepanel/sidepanel"),
  },
  outdir: DIST,
};

const guardBuildConfig = {
  ...commonOpts,
  format: "iife",
  entryPoints: [resolveEntry("content/guard")],
  outfile: path.join(DIST, "content/guard.js"),
};

async function main() {
  const t0 = performance.now();
  if (!isWatch) {
    fs.rmSync(DIST, { recursive: true, force: true });
  }
  fs.mkdirSync(DIST, { recursive: true });
  copyStaticAssets();

  if (isWatch) {
    const [ctxEsm, ctxGuard] = await Promise.all([
      esbuild.context(esmBuildConfig),
      esbuild.context(guardBuildConfig),
    ]);
    await Promise.all([ctxEsm.watch(), ctxGuard.watch()]);
    console.log(`[build] Watching Open Translate -> dist/ (${isDev ? "dev" : "prod"})`);
    return;
  }

  await Promise.all([
    esbuild.build(esmBuildConfig),
    esbuild.build(guardBuildConfig),
  ]);

  const elapsedMs = Math.round(performance.now() - t0);
  const totalKb = (dirSizeBytes(DIST) / 1024).toFixed(1);
  const entrySizes = [
    "background/service-worker.js",
    "content/guard.js",
    "content/main.js",
    "content/rule-picker.js",
    "options/options.js",
    "popup/popup.js",
    "sidepanel/sidepanel.js",
  ].map((rel) => {
    const kb = (fs.statSync(path.join(DIST, rel)).size / 1024).toFixed(1);
    return `  - ${rel}: ${kb} KB`;
  });
  console.log(`[build] Built dist/ (${isDev ? "dev" : "prod"}) in ${elapsedMs}ms — total ${totalKb} KB`);
  console.log(entrySizes.join("\n"));
}

main().catch((err) => {
  console.error("[build] Failed:", err);
  process.exit(1);
});

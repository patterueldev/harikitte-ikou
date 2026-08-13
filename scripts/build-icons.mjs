#!/usr/bin/env node
/**
 * Single source of truth: assets/source/icon.jpg.
 *
 * Squares it to a 1024x1024 PNG (assets/icon.png — the exact filename
 * @capacitor/assets' "easy mode" looks for), then generates every
 * platform's icon set from that square:
 *   - iOS / Android: via @capacitor/assets (full AppIcon.appiconset +
 *     mipmap densities + adaptive-icon layers)
 *   - Web/PWA: apps/web/public/{favicon-32,favicon-16,icon-192,icon-512}.png
 *   - Tauri desktop: src-tauri/icons/{32x32,128x128,128x128@2x,icon}.png,
 *     icon.ico, icon.icns
 *
 * Requires ImageMagick (`brew install imagemagick`) for resizing, and on
 * macOS `iconutil` (bundled with Xcode) for the .icns — .icns generation
 * is skipped with a warning on other platforms.
 *
 * iOS/Android generation only runs if those native projects already exist
 * (created via `cap add ios` / `cap add android`) — @capacitor/assets
 * needs somewhere to write into. Web and Tauri icons always regenerate.
 *
 * NOTE: once run against real artwork (rather than the placeholder), every
 * file this script writes is a derivative of that artwork. Check it's
 * covered by .gitignore before committing — see the note there.
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const sourcePath = join(root, "assets/source/icon.jpg");
const squaredPath = join(root, "assets/icon.png");
const iosDir = join(root, "ios/App");
const androidDir = join(root, "android");
const webPublicDir = join(root, "apps/web/public");
const tauriIconsDir = join(root, "src-tauri/icons");

const ICON_SIZE = 1024;

function sh(cmd, args) {
  execFileSync(cmd, args, { stdio: "inherit" });
}

function requireImageMagick() {
  try {
    execFileSync("magick", ["-version"], { stdio: "ignore" });
  } catch {
    console.error(
      "✗ ImageMagick (`magick`) not found on PATH. Install it (e.g. `brew install imagemagick`) and rerun.",
    );
    process.exit(1);
  }
}

function ensurePlaceholderSource() {
  if (existsSync(sourcePath)) return;
  console.warn(
    "! assets/source/icon.jpg not found — generating a plain placeholder square.\n" +
      "  Drop the real artwork at that path and rerun `pnpm build:icons` when you have it.",
  );
  mkdirSync(dirname(sourcePath), { recursive: true });
  sh("magick", [
    "-size",
    `${ICON_SIZE}x${ICON_SIZE}`,
    "xc:#0a0a0a",
    "-gravity",
    "center",
    "-fill",
    "#f5c518",
    "-font",
    "Helvetica-Bold",
    "-pointsize",
    "160",
    "-annotate",
    "0",
    "波",
    sourcePath.replace(/\.jpg$/, ".png"),
  ]);
  // keep the declared source extension consistent regardless of what got written
  sh("magick", [sourcePath.replace(/\.jpg$/, ".png"), sourcePath]);
}

/** Center-crop to square, resize to 1024x1024, flatten to opaque PNG. */
function buildSquaredIcon() {
  mkdirSync(dirname(squaredPath), { recursive: true });
  sh("magick", [
    sourcePath,
    "-auto-orient",
    "-gravity",
    "center",
    // crop to the smaller of width/height (a square) centered on the image,
    // then scale that square to the target icon size
    "-resize",
    `${ICON_SIZE}x${ICON_SIZE}^`,
    "-extent",
    `${ICON_SIZE}x${ICON_SIZE}`,
    "-background",
    "white",
    "-flatten",
    squaredPath,
  ]);
  console.log(`✓ ${relative(squaredPath)}`);
}

function generateNativeIcons() {
  const targets = [];
  if (existsSync(iosDir)) targets.push("--ios");
  else console.log("· skipping iOS icons — run `cap add ios` first");

  if (existsSync(androidDir)) targets.push("--android");
  else console.log("· skipping Android icons — run `cap add android` first");

  if (targets.length === 0) return;

  sh("pnpm", ["exec", "capacitor-assets", "generate", ...targets]);
  console.log(`✓ native icons generated (${targets.join(", ")})`);
}

function resizePng(size, outPath) {
  sh("magick", [squaredPath, "-resize", `${size}x${size}`, outPath]);
  console.log(`✓ ${relative(outPath)}`);
}

function buildWebIcons() {
  mkdirSync(webPublicDir, { recursive: true });
  resizePng(16, join(webPublicDir, "favicon-16.png"));
  resizePng(32, join(webPublicDir, "favicon-32.png"));
  resizePng(192, join(webPublicDir, "icon-192.png"));
  resizePng(512, join(webPublicDir, "icon-512.png"));
}

function buildTauriIcons() {
  mkdirSync(tauriIconsDir, { recursive: true });
  resizePng(32, join(tauriIconsDir, "32x32.png"));
  resizePng(128, join(tauriIconsDir, "128x128.png"));
  resizePng(256, join(tauriIconsDir, "128x128@2x.png"));
  resizePng(ICON_SIZE, join(tauriIconsDir, "icon.png"));

  const icoPath = join(tauriIconsDir, "icon.ico");
  sh("magick", [
    join(tauriIconsDir, "32x32.png"),
    join(tauriIconsDir, "128x128.png"),
    join(tauriIconsDir, "128x128@2x.png"),
    icoPath,
  ]);
  console.log(`✓ ${relative(icoPath)}`);

  buildIcns(join(tauriIconsDir, "icon.icns"));
}

/** macOS-only: needs `iconutil`, which ships with Xcode/Command Line Tools. */
function buildIcns(outPath) {
  if (process.platform !== "darwin") {
    console.log(`· skipping ${relative(outPath)} — .icns generation needs macOS's iconutil`);
    return;
  }
  const iconset = mkdtempSync(join(tmpdir(), "harikitte-icon-")) + ".iconset";
  mkdirSync(iconset);
  try {
    const sizes = [
      [16, "icon_16x16"],
      [32, "icon_16x16@2x"],
      [32, "icon_32x32"],
      [64, "icon_32x32@2x"],
      [128, "icon_128x128"],
      [256, "icon_128x128@2x"],
      [256, "icon_256x256"],
      [512, "icon_256x256@2x"],
      [512, "icon_512x512"],
      [1024, "icon_512x512@2x"],
    ];
    for (const [size, name] of sizes) {
      sh("magick", [squaredPath, "-resize", `${size}x${size}`, join(iconset, `${name}.png`)]);
    }
    sh("iconutil", ["-c", "icns", iconset, "-o", outPath]);
    console.log(`✓ ${relative(outPath)}`);
  } finally {
    rmSync(iconset, { recursive: true, force: true });
  }
}

function relative(p) {
  return p.startsWith(root) ? p.slice(root.length + 1) : p;
}

function main() {
  requireImageMagick();
  ensurePlaceholderSource();
  buildSquaredIcon();
  generateNativeIcons();
  buildWebIcons();
  buildTauriIcons();
  console.log("Done.");
}

main();

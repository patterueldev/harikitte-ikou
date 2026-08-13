#!/usr/bin/env node
/**
 * Single source of truth: assets/source/icon.jpg.
 *
 * Squares it to a 1024x1024 PNG (assets/icon.png — the exact filename
 * @capacitor/assets' "easy mode" looks for), then runs @capacitor/assets
 * to generate the full native icon set: every iOS AppIcon.appiconset size
 * and every Android mipmap density, plus an adaptive-icon layer for
 * Android 8+. Requires ImageMagick (`brew install imagemagick`) for the
 * crop/resize step.
 *
 * Only touches ios/ and/or android/ if those native projects already
 * exist (created via `cap add ios` / `cap add android`) — @capacitor/assets
 * needs somewhere to write into.
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const sourcePath = join(root, "assets/source/icon.jpg");
const squaredPath = join(root, "assets/icon.png");
const iosDir = join(root, "ios/App");
const androidDir = join(root, "android");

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

function relative(p) {
  return p.startsWith(root) ? p.slice(root.length + 1) : p;
}

function main() {
  requireImageMagick();
  ensurePlaceholderSource();
  buildSquaredIcon();
  generateNativeIcons();
  console.log("Done.");
}

main();

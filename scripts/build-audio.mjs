#!/usr/bin/env node
/**
 * Single source of truth: assets/source/harikitte.mp3.
 *
 * Everything downstream is generated from it, so supplying the real clip
 * later is a one-file drop plus a rerun of this script — no code changes.
 * Requires ffmpeg (and ffprobe) on PATH.
 *
 * Generates:
 *   apps/web/src/assets/harikitte.mp3       — web/desktop/mobile playback
 *   android/app/src/main/res/raw/harikitte.wav  — notification-channel sound
 *   ios/App/App/harikitte.wav               — bundled notification sound
 *
 * The web variant lives under src/ (not public/) and gets imported with a
 * `?inline` suffix so Vite embeds it as a base64 data URI directly in the
 * JS bundle, rather than serving it as a separate fetched file. That's not
 * just a size optimization: Capacitor's iOS WebView serves bundled assets
 * through a virtual `capacitor://localhost` address, and fetch() against
 * that address has been observed to fail for this binary file specifically
 * (resolves with an empty, zero-status Response instead of the real
 * content) even though the file is genuinely sitting in the app bundle.
 * Inlining sidesteps that whole path — decodeAudioData gets the bytes
 * straight from the loaded JS, identically on every platform, with no
 * request to resolve at all.
 *
 * The Android/iOS notification-sound variants are unaffected by this —
 * those are read directly off disk by each OS's notification system, not
 * fetched through a WebView, and are only written if those native projects
 * already exist (created via `cap add android` / `cap add ios`) — until
 * then there's nowhere for them to go.
 *
 * Constraints this script accounts for (see plan §4/§5):
 *   - iOS notification sounds must be bundled and under 30s, and `.wav`.
 *   - Android 8+ ignores per-notification `sound`; the channel's sound
 *     file goes in res/raw as `.wav`.
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const sourcePath = join(root, "assets/source/harikitte.mp3");
const webOut = join(root, "apps/web/src/assets/harikitte.mp3");
const androidRawDir = join(root, "android/app/src/main/res/raw");
const androidOut = join(androidRawDir, "harikitte.wav");
const iosDir = join(root, "ios/App/App");
const iosOut = join(iosDir, "harikitte.wav");

const NOTIFICATION_MAX_SECONDS = 30;

function sh(cmd, args) {
  execFileSync(cmd, args, { stdio: "inherit" });
}

function tool(cmd, args) {
  return execFileSync(cmd, args, { encoding: "utf8" }).trim();
}

function requireFfmpeg() {
  for (const bin of ["ffmpeg", "ffprobe"]) {
    try {
      execFileSync(bin, ["-version"], { stdio: "ignore" });
    } catch {
      console.error(
        `✗ ${bin} not found on PATH. Install it (e.g. \`brew install ffmpeg\`) and rerun.`,
      );
      process.exit(1);
    }
  }
}

function durationSeconds(path) {
  const out = tool("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    path,
  ]);
  return Number.parseFloat(out);
}

function ensurePlaceholderSource() {
  if (existsSync(sourcePath)) return false;
  console.warn(
    "! assets/source/harikitte.mp3 not found — generating a short placeholder tone.\n" +
      "  Drop the real clip at that path and rerun `pnpm build:audio` when you have it.",
  );
  mkdirSync(dirname(sourcePath), { recursive: true });
  // ~400ms two-tone chirp (880Hz -> 1320Hz) so it's audibly distinct from
  // silence in testing, built from two lavfi sine inputs concatenated.
  sh("ffmpeg", [
    "-y",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=880:duration=0.2",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=1320:duration=0.2",
    "-filter_complex",
    "[0:a][1:a]concat=n=2:v=0:a=1[joined];[joined]afade=t=in:d=0.02,afade=t=out:st=0.36:d=0.02[a]",
    "-map",
    "[a]",
    "-ar",
    "44100",
    "-ac",
    "1",
    "-b:a",
    "128k",
    sourcePath,
  ]);
  return true;
}

function buildWebVariant() {
  mkdirSync(dirname(webOut), { recursive: true });
  sh("ffmpeg", ["-y", "-i", sourcePath, "-ar", "44100", "-b:a", "160k", webOut]);
  console.log(`✓ ${relative(webOut)}`);
}

function buildNotificationWav(outPath, label) {
  const duration = durationSeconds(sourcePath);
  const args = ["-y", "-i", sourcePath, "-ar", "44100", "-ac", "1"];
  if (duration > NOTIFICATION_MAX_SECONDS) {
    console.warn(
      `! Source clip is ${duration.toFixed(1)}s, over the ${NOTIFICATION_MAX_SECONDS}s ` +
        `notification-sound limit — trimming the ${label} copy to fit.`,
    );
    args.push("-t", String(NOTIFICATION_MAX_SECONDS - 0.5));
  }
  args.push(outPath);
  sh("ffmpeg", args);
  console.log(`✓ ${relative(outPath)}`);
}

function relative(p) {
  return p.startsWith(root) ? p.slice(root.length + 1) : p;
}

function main() {
  requireFfmpeg();
  ensurePlaceholderSource();
  buildWebVariant();

  if (existsSync(join(root, "android"))) {
    mkdirSync(androidRawDir, { recursive: true });
    buildNotificationWav(androidOut, "Android");
  } else {
    console.log("· skipping Android variant — run `cap add android` first");
  }

  if (existsSync(iosDir)) {
    buildNotificationWav(iosOut, "iOS");
    console.log(
      "  Reminder: drag harikitte.wav into the Xcode project (App target, " +
        '"Copy items if needed") so it\'s bundled — a plain file-system copy ' +
        "alone won't add it as a build resource.",
    );
  } else {
    console.log("· skipping iOS variant — run `cap add ios` first");
  }

  console.log("Done.");
}

main();

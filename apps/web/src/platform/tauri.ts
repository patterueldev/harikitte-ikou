import { invoke } from "@tauri-apps/api/core";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import type { PlatformAdapter } from "./types.js";

/**
 * Desktop shell (macOS/Windows). Playback itself still runs in the
 * AudioEngine inside the webview — the webview stays alive while the
 * window is hidden to the tray (see src-tauri's onCloseRequested handler),
 * so no separate Rust-side audio path is needed. This adapter only wires
 * up what a webview can't do on its own: autostart-at-login.
 */
export const tauriAdapter: PlatformAdapter = {
  id: "tauri",
  capabilities: {
    backgroundAudio: true, // the hidden/tray-resident window keeps running
    scheduledNotifications: false,
    autostart: true,
    tray: true,
  },

  async requestPermissions() {
    return true; // no OS permission gate applies here
  },

  async scheduleQueue() {
    // no-op — desktop relies on the live AudioEngine, not a pre-built queue
  },

  async cancelQueue() {
    // no-op
  },

  autostart: {
    enable,
    disable: async () => {
      await disable();
    },
    isEnabled,
  },

  // Backed by src-tauri/src/icloud_sync.rs (macOS-only Rust commands,
  // registered via invoke_handler — not compiled at all on Windows). No
  // platform check needed here: on Windows the invoke() calls simply
  // reject, which storage.ts's withCloudSync already treats as "cloud
  // unavailable right now" rather than an error worth surfacing.
  cloudSettingsSync: {
    get: () => invoke<string | null>("icloud_get").then((v) => v ?? undefined),
    set: (value: string) => invoke("icloud_set", { value }),
  },
};

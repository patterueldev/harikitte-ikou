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
};

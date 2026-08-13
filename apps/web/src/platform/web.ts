import type { PlatformAdapter } from "./types.js";

/**
 * Plain browser tab. No background execution story at all — relies
 * entirely on the foreground AudioEngine's look-ahead scheduler. Honest
 * about its limits: works while the tab is open (backgrounded/minimized is
 * fine — that's exactly what the look-ahead scheduler handles — but a
 * closed tab or terminated browser process stops everything).
 */
export const webAdapter: PlatformAdapter = {
  id: "web",
  capabilities: {
    backgroundAudio: false,
    scheduledNotifications: false,
    autostart: false,
    tray: false,
  },
  async requestPermissions() {
    return true;
  },
  async scheduleQueue() {
    // no-op — the web adapter has nothing to pre-schedule against
  },
  async cancelQueue() {
    // no-op
  },
};

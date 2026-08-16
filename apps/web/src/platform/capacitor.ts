import { Capacitor, registerPlugin } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import type { PlatformAdapter } from "./types.js";

/**
 * Bridges to a hand-written native plugin (no npm package — see
 * native/ios/ICloudSyncPlugin.swift) wrapping NSUbiquitousKeyValueStore.
 * iOS only; on Android there's nothing registered under this name, so
 * `cloudSettingsSync` below is simply omitted rather than left to fail.
 */
interface ICloudSyncPlugin {
  get(): Promise<{ value?: string }>;
  set(options: { value: string }): Promise<void>;
}
const ICloudSync = registerPlugin<ICloudSyncPlugin>("ICloudSync");

/**
 * Default mobile background mode: pre-schedule a queue of local
 * notifications whose *sound* is the call clip itself. This fires even
 * after the app has been swiped away, at negligible battery cost — the OS
 * owns delivery, not our process.
 *
 * Constraints baked in here (see plan §4 for sourcing):
 * - iOS: the sound file must be bundled in the app and under 30s, and the
 *   platform caps pending notifications at ~64 — we schedule well under
 *   that and expect the caller to refill on app-foreground.
 * - Android 8+: per-notification `sound` is ignored; a notification
 *   channel must be created up front with its own `sound`, and each
 *   notification references that channel by id.
 * - Android 12+: exact delivery needs the SCHEDULE_EXACT_ALARM permission
 *   declared in the manifest (see android/README notes); `allowWhileIdle`
 *   keeps Doze from silently dropping delivery, though Doze still caps
 *   alarms at roughly one per 9 minutes per app.
 */

// v2: bumped from "harikitte" because Android notification channels are
// immutable once created — an earlier install created that channel before
// res/raw/harikitte.wav existed, so it permanently locked in "no sound" for
// any device that had already run the app. Changing the sound/importance in
// code always requires bumping this id, never just editing createChannel().
const CHANNEL_ID = "harikitte_v2";
const NOTIFICATION_ID_BASE = 1000;
/** Stay comfortably under iOS's ~64 pending-notification ceiling. */
export const MAX_QUEUE_LENGTH = 48;

let channelReady = false;

async function ensureAndroidChannel(): Promise<void> {
  if (channelReady || Capacitor.getPlatform() !== "android") return;
  await LocalNotifications.createChannel({
    id: CHANNEL_ID,
    name: "Harikitte Ikou",
    description: "The call itself, at unpredictable intervals.",
    sound: "harikitte.wav", // res/raw/harikitte.wav
    importance: 5, // IMPORTANCE_HIGH — needed for heads-up + sound
    visibility: 1,
  });
  channelReady = true;
}

export const capacitorAdapter: PlatformAdapter = {
  id: "capacitor",
  capabilities: {
    backgroundAudio: false, // covered separately by the opt-in "live" mode
    scheduledNotifications: true,
    autostart: false,
    tray: false,
  },

  async requestPermissions() {
    const status = await LocalNotifications.requestPermissions();
    return status.display === "granted";
  },

  async scheduleQueue(fireTimes: number[]) {
    await this.cancelQueue();
    await ensureAndroidChannel();

    const queued = fireTimes.slice(0, MAX_QUEUE_LENGTH);
    if (queued.length === 0) return;

    await LocalNotifications.schedule({
      notifications: queued.map((atMs, i) => ({
        id: NOTIFICATION_ID_BASE + i,
        title: "Harikitte Ikou!",
        body: "ハリキッていこう！",
        sound: "harikitte.wav",
        channelId: CHANNEL_ID, // Android 8+: this is what actually picks the sound
        schedule: {
          at: new Date(atMs),
          allowWhileIdle: true,
        },
      })),
    });
  },

  async cancelQueue() {
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map((n) => ({ id: n.id })),
      });
    }
  },

  cloudSettingsSync:
    Capacitor.getPlatform() === "ios"
      ? {
          get: async () => (await ICloudSync.get()).value,
          set: async (value: string) => {
            await ICloudSync.set({ value });
          },
        }
      : undefined,
};

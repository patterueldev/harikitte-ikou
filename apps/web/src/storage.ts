import { Preferences } from "@capacitor/preferences";
import type { Settings, SettingsStorage } from "@harikitte/core";
import type { PlatformAdapter } from "./platform/types.js";

// Bumped from .v1: the stored value is now an envelope carrying a
// timestamp, not a bare Settings object — needed so cloud-synced devices
// can tell which copy is newer. Old .v1 data is just abandoned; it's a
// cache, not user data worth migrating.
const KEY = "harikitte.settings.v2";

interface Envelope {
  settings: Partial<Settings>;
  updatedAt: number;
}

function parseEnvelope(raw: string | null | undefined): Envelope | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as Partial<Envelope> | null;
    if (!parsed || typeof parsed !== "object" || !("settings" in parsed)) {
      return undefined;
    }
    return {
      settings: parsed.settings ?? {},
      updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0,
    };
  } catch {
    return undefined;
  }
}

function serializeEnvelope(settings: Partial<Settings>, updatedAt: number): string {
  return JSON.stringify({ settings, updatedAt } satisfies Envelope);
}

/** Raw envelope read/write, one per underlying store. Kept separate from
 * the public `SettingsStorage` shape (which only exposes bare Settings)
 * because the cloud-sync combinator below needs the `updatedAt` that
 * `SettingsStorage.load()` doesn't carry. */
interface RawEnvelopeStore {
  read(): Promise<Envelope | undefined>;
  write(settings: Partial<Settings>, updatedAt: number): Promise<void>;
}

/** Works in any browser-flavored context: plain web, and the webviews
 * Tauri and Capacitor both embed. */
const localRawStore: RawEnvelopeStore = {
  async read() {
    return parseEnvelope(localStorage.getItem(KEY));
  },
  async write(settings, updatedAt) {
    localStorage.setItem(KEY, serializeEnvelope(settings, updatedAt));
  },
};

/** Native preference storage — sturdier than WebView localStorage on
 * mobile (survives WebView data clears, works from native code too). */
const capacitorRawStore: RawEnvelopeStore = {
  async read() {
    const { value } = await Preferences.get({ key: KEY });
    return parseEnvelope(value);
  },
  async write(settings, updatedAt) {
    await Preferences.set({ key: KEY, value: serializeEnvelope(settings, updatedAt) });
  },
};

function toSettingsStorage(raw: RawEnvelopeStore): SettingsStorage {
  return {
    async load() {
      return (await raw.read())?.settings;
    },
    async save(settings) {
      await raw.write(settings, Date.now());
    },
  };
}

export const localStorageSettings: SettingsStorage = toSettingsStorage(localRawStore);
export const capacitorPreferencesSettings: SettingsStorage = toSettingsStorage(capacitorRawStore);

/**
 * Wraps a local raw store with an optional cloud channel. `load()` reads
 * both in parallel and keeps whichever `updatedAt` is newer (last-write-wins
 * — there's no stronger consistency promise here, and none is needed for a
 * settings screen nobody's staring at in real time), then writes the winner
 * back to local so the next load is fast/offline-safe even if this one came
 * from the cloud. `save()` always writes local first, then best-effort
 * mirrors to the cloud — a missed cloud write should never break the app,
 * same discipline as the existing local-save failure handling.
 */
function withCloudSync(
  local: RawEnvelopeStore,
  cloud: NonNullable<PlatformAdapter["cloudSettingsSync"]>,
): SettingsStorage {
  return {
    async load() {
      const [localEnv, cloudRaw] = await Promise.all([
        local.read(),
        cloud.get().catch(() => undefined),
      ]);
      const cloudEnv = parseEnvelope(cloudRaw);
      const winner =
        cloudEnv && (!localEnv || cloudEnv.updatedAt > localEnv.updatedAt) ? cloudEnv : localEnv;
      if (winner && winner !== localEnv) {
        await local.write(winner.settings, winner.updatedAt).catch(() => {});
      }
      return winner?.settings;
    },
    async save(settings) {
      const updatedAt = Date.now();
      await local.write(settings, updatedAt);
      await cloud.set(serializeEnvelope(settings, updatedAt)).catch(() => {
        // best-effort — a missed cloud write should never break the app
      });
    },
  };
}

export function getSettingsStorage(adapter: PlatformAdapter): SettingsStorage {
  const rawStore = adapter.id === "capacitor" ? capacitorRawStore : localRawStore;
  return adapter.cloudSettingsSync
    ? withCloudSync(rawStore, adapter.cloudSettingsSync)
    : toSettingsStorage(rawStore);
}

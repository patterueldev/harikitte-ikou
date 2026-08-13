import { Preferences } from "@capacitor/preferences";
import type { Settings, SettingsStorage } from "@harikitte/core";

const KEY = "harikitte.settings.v1";

/** Works in any browser-flavored context: plain web, and the webviews
 * Tauri and Capacitor both embed. */
export const localStorageSettings: SettingsStorage = {
  async load() {
    const raw = localStorage.getItem(KEY);
    if (!raw) return undefined;
    try {
      return JSON.parse(raw) as Partial<Settings>;
    } catch {
      return undefined;
    }
  },
  async save(settings: Settings) {
    localStorage.setItem(KEY, JSON.stringify(settings));
  },
};

/** Native preference storage — sturdier than WebView localStorage on
 * mobile (survives WebView data clears, works from native code too). */
export const capacitorPreferencesSettings: SettingsStorage = {
  async load() {
    const { value } = await Preferences.get({ key: KEY });
    if (!value) return undefined;
    try {
      return JSON.parse(value) as Partial<Settings>;
    } catch {
      return undefined;
    }
  },
  async save(settings: Settings) {
    await Preferences.set({ key: KEY, value: JSON.stringify(settings) });
  },
};

export function getSettingsStorage(platformId: string): SettingsStorage {
  return platformId === "capacitor"
    ? capacitorPreferencesSettings
    : localStorageSettings;
}

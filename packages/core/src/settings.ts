export type MobileMode = "notifications" | "live";

export interface QuietHours {
  /** Minutes since midnight, local time, inclusive start. */
  start: number;
  /** Minutes since midnight, local time, exclusive end. */
  end: number;
}

export interface Settings {
  /** Average gap between calls, in ms. */
  mean: number;
  /** Hard floor on the gap, in ms. */
  min: number;
  /** Hard ceiling on the gap, in ms. */
  max: number;
  /** 0..1 */
  volume: number;
  enabled: boolean;
  mobileMode: MobileMode;
  quietHours?: QuietHours;
}

const MINUTE = 60_000;

export const DEFAULT_SETTINGS: Settings = {
  mean: 20 * MINUTE,
  min: 5 * MINUTE,
  max: 45 * MINUTE,
  volume: 0.8,
  enabled: false,
  mobileMode: "notifications",
};

export class SettingsValidationError extends Error {}

export function validateSettings(settings: Settings): void {
  const { mean, min, max, volume, quietHours } = settings;
  if (!(min > 0)) throw new SettingsValidationError("min must be > 0");
  if (!(max > min)) throw new SettingsValidationError("max must be > min");
  if (!(mean > min && mean < max)) {
    throw new SettingsValidationError(
      "mean must lie strictly between min and max",
    );
  }
  if (!(volume >= 0 && volume <= 1)) {
    throw new SettingsValidationError("volume must be within [0, 1]");
  }
  if (quietHours) {
    const { start, end } = quietHours;
    const inRange = (m: number) => Number.isInteger(m) && m >= 0 && m < 1440;
    if (!inRange(start) || !inRange(end)) {
      throw new SettingsValidationError(
        "quietHours start/end must be integer minutes in [0, 1440)",
      );
    }
  }
}

/** True if `whenMs` (epoch ms, evaluated in local time) falls within quiet hours. */
export function isWithinQuietHours(
  quietHours: QuietHours | undefined,
  whenMs: number,
): boolean {
  if (!quietHours) return false;
  const { start, end } = quietHours;
  const d = new Date(whenMs);
  const minutesOfDay = d.getHours() * 60 + d.getMinutes();
  if (start === end) return false; // zero-length window disables the feature
  if (start < end) {
    return minutesOfDay >= start && minutesOfDay < end;
  }
  // wraps past midnight, e.g. 23:00 -> 07:00
  return minutesOfDay >= start || minutesOfDay < end;
}

/**
 * Minimal storage port. Implementations: `localStorage` (web),
 * `@capacitor/preferences` (mobile), or a Tauri-side store — the core
 * package stays free of any of those imports.
 */
export interface SettingsStorage {
  load(): Promise<Partial<Settings> | undefined>;
  save(settings: Settings): Promise<void>;
}

export function mergeWithDefaults(partial: Partial<Settings> | undefined): Settings {
  const merged: Settings = { ...DEFAULT_SETTINGS, ...partial };
  validateSettings(merged);
  return merged;
}

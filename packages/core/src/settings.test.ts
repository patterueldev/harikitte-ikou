import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  SettingsValidationError,
  isWithinQuietHours,
  mergeWithDefaults,
  validateSettings,
} from "./settings.js";

describe("validateSettings", () => {
  it("accepts the defaults", () => {
    expect(() => validateSettings(DEFAULT_SETTINGS)).not.toThrow();
  });

  it("rejects volume outside [0, 1]", () => {
    expect(() =>
      validateSettings({ ...DEFAULT_SETTINGS, volume: 1.5 }),
    ).toThrow(SettingsValidationError);
    expect(() =>
      validateSettings({ ...DEFAULT_SETTINGS, volume: -0.1 }),
    ).toThrow(SettingsValidationError);
  });

  it("rejects malformed quiet hours", () => {
    expect(() =>
      validateSettings({
        ...DEFAULT_SETTINGS,
        quietHours: { start: -1, end: 100 },
      }),
    ).toThrow(SettingsValidationError);
    expect(() =>
      validateSettings({
        ...DEFAULT_SETTINGS,
        quietHours: { start: 100, end: 1500 },
      }),
    ).toThrow(SettingsValidationError);
  });
});

describe("mergeWithDefaults", () => {
  it("fills in missing fields from defaults", () => {
    const merged = mergeWithDefaults({ volume: 0.3 });
    expect(merged.volume).toBe(0.3);
    expect(merged.mean).toBe(DEFAULT_SETTINGS.mean);
  });

  it("validates the merged result", () => {
    expect(() => mergeWithDefaults({ volume: 5 })).toThrow(
      SettingsValidationError,
    );
  });
});

describe("isWithinQuietHours", () => {
  it("returns false when unset", () => {
    expect(isWithinQuietHours(undefined, Date.now())).toBe(false);
  });

  it("handles a same-day window", () => {
    const qh = { start: 9 * 60, end: 17 * 60 }; // 09:00-17:00
    const noon = new Date();
    noon.setHours(12, 0, 0, 0);
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    expect(isWithinQuietHours(qh, noon.getTime())).toBe(true);
    expect(isWithinQuietHours(qh, midnight.getTime())).toBe(false);
  });

  it("handles a window that wraps past midnight", () => {
    const qh = { start: 23 * 60, end: 7 * 60 }; // 23:00-07:00
    const lateNight = new Date();
    lateNight.setHours(23, 30, 0, 0);
    const earlyMorning = new Date();
    earlyMorning.setHours(3, 0, 0, 0);
    const midday = new Date();
    midday.setHours(13, 0, 0, 0);
    expect(isWithinQuietHours(qh, lateNight.getTime())).toBe(true);
    expect(isWithinQuietHours(qh, earlyMorning.getTime())).toBe(true);
    expect(isWithinQuietHours(qh, midday.getTime())).toBe(false);
  });
});

import { Capacitor } from "@capacitor/core";
import { isTauri } from "@tauri-apps/api/core";
import type { PlatformAdapter } from "./types.js";
import { webAdapter } from "./web.js";

export type { PlatformAdapter, PlatformCapabilities, PlatformId } from "./types.js";

let cached: PlatformAdapter | null = null;

/**
 * Picks the right adapter at runtime. Tauri and Capacitor's native modules
 * are only imported once we've confirmed we're actually inside that shell,
 * so a plain browser tab never pays for code it can't use.
 */
export async function getPlatformAdapter(): Promise<PlatformAdapter> {
  if (cached) return cached;

  if (isTauri()) {
    const { tauriAdapter } = await import("./tauri.js");
    cached = tauriAdapter;
    return cached;
  }

  if (Capacitor.isNativePlatform()) {
    const { capacitorAdapter } = await import("./capacitor.js");
    cached = capacitorAdapter;
    return cached;
  }

  cached = webAdapter;
  return cached;
}

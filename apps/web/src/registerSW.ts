import { Capacitor } from "@capacitor/core";
import { isTauri } from "@tauri-apps/api/core";

/**
 * The PWA service worker exists purely for the plain-web target (offline
 * install, precached audio). Registering it inside Tauri's or Capacitor's
 * embedded WebView has been observed to break same-origin `fetch()`
 * entirely — a request that should resolve normally instead comes back as
 * an opaque, zero-status failure. Native shells don't need it anyway:
 * every asset already ships on disk, so there's nothing for a service
 * worker to cache offline that isn't already local.
 */
export async function registerServiceWorkerIfWeb(): Promise<void> {
  if (isTauri() || Capacitor.isNativePlatform()) return;
  const { registerSW } = await import("virtual:pwa-register");
  registerSW({ immediate: true });
}

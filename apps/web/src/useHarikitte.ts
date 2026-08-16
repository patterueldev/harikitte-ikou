import { useCallback, useEffect, useRef, useState } from "react";
import {
  createDefaultRandomSource,
  DEFAULT_SETTINGS,
  mergeWithDefaults,
  nextInterval,
  planFireTimes,
  validateSettings,
  type RandomSource,
  type Settings,
} from "@harikitte/core";
import { AudioEngine } from "./audio/engine.js";
import { getPlatformAdapter, type PlatformAdapter } from "./platform/index.js";
import { getSettingsStorage } from "./storage.js";
// Inlined as a base64 data: URI at build time (see scripts/build-audio.mjs)
// rather than served as a separate file — see that script's comment for
// why plain fetch() of a bundled file isn't reliable in Capacitor's iOS
// WebView.
import AUDIO_URL from "./assets/harikitte.mp3?inline";
/** Stay comfortably under iOS's ~64 pending-notification ceiling. */
const NOTIFICATION_QUEUE_SIZE = 48;

export type EngineStatus = "loading" | "idle" | "running" | "error";

export function useHarikitte() {
  const [platform, setPlatform] = useState<PlatformAdapter | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [status, setStatus] = useState<EngineStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [lastFiredAt, setLastFiredAt] = useState<number | null>(null);
  const [pendingQueueCount, setPendingQueueCount] = useState<number | null>(null);

  const rngRef = useRef<RandomSource | null>(null);
  const engineRef = useRef<AudioEngine | null>(null);
  const settingsRef = useRef(settings); // always-current copy for stable closures
  settingsRef.current = settings;

  if (!rngRef.current) rngRef.current = createDefaultRandomSource();
  if (!engineRef.current) engineRef.current = new AudioEngine();

  // Bootstrap: detect platform, load persisted settings. `enabled` is
  // always forced false on load — nothing is actually running yet (the
  // AudioContext needs a fresh user gesture), so a stale "was running"
  // flag from a previous session would just be a lie.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const adapter = await getPlatformAdapter();
      const storage = getSettingsStorage(adapter);
      const stored = await storage.load();
      if (cancelled) return;
      setPlatform(adapter);
      setSettings({ ...mergeWithDefaults(stored), enabled: false });
      setStatus("idle");
    })().catch((e: unknown) => {
      if (!cancelled) {
        setError(e instanceof Error ? e.message : String(e));
        setStatus("error");
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    return () => engine?.dispose();
  }, []);

  // Persist settings whenever they change.
  useEffect(() => {
    if (!platform) return;
    const storage = getSettingsStorage(platform);
    storage.save(settings).catch(() => {
      // best-effort — losing a settings write isn't fatal
    });
  }, [platform, settings]);

  // Pick up settings changed on another device (cloud-synced platforms
  // only — a no-op elsewhere, since getSettingsStorage falls back to a
  // plain local store when the adapter has no cloudSettingsSync) whenever
  // this app returns to the foreground. Pull-based, not push/observer —
  // fine for a settings screen nobody's staring at in real time. `enabled`
  // is deliberately excluded from the merge: it's never trusted from
  // storage (see the bootstrap effect above), it reflects this device's
  // own actually-running state, not something to sync.
  useEffect(() => {
    if (!platform) return;
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      const storage = getSettingsStorage(platform);
      storage
        .load()
        .then((stored) => {
          if (!stored) return;
          setSettings((s) => ({ ...mergeWithDefaults(stored), enabled: s.enabled }));
        })
        .catch(() => {
          // best-effort — a missed refresh just means the next one catches up
        });
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [platform]);

  // Keep live playback volume in sync without needing a restart.
  useEffect(() => {
    engineRef.current?.setVolume(settings.volume);
  }, [settings.volume]);

  const usesQueue =
    platform?.capabilities.scheduledNotifications === true &&
    settings.mobileMode === "notifications";

  const start = useCallback(async () => {
    const adapter = platform;
    const rng = rngRef.current;
    const engine = engineRef.current;
    if (!adapter || !rng || !engine) return;

    setError(null);
    try {
      const granted = await adapter.requestPermissions();
      if (!granted) {
        setError(
          "Permission was not granted — enable notifications for this app in system settings.",
        );
        return;
      }

      if (usesQueue) {
        const fireTimes = planFireTimes(
          rng,
          Date.now(),
          NOTIFICATION_QUEUE_SIZE,
          settingsRef.current,
        );
        await adapter.scheduleQueue(fireTimes);
        setPendingQueueCount(fireTimes.length);
      } else {
        await engine.start(AUDIO_URL, () => nextInterval(rng, settingsRef.current), {
          onFire: (firedAt) => setLastFiredAt(firedAt),
        });
      }

      setSettings((s) => ({ ...s, enabled: true }));
      setStatus("running");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus("error");
    }
  }, [platform, usesQueue]);

  const stop = useCallback(async () => {
    const adapter = platform;
    const engine = engineRef.current;
    if (usesQueue && adapter) {
      await adapter.cancelQueue();
      setPendingQueueCount(0);
    } else {
      engine?.stop();
    }
    setSettings((s) => ({ ...s, enabled: false }));
    setStatus("idle");
  }, [platform, usesQueue]);

  const testPlay = useCallback(async () => {
    try {
      await engineRef.current?.testPlay(AUDIO_URL);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      try {
        validateSettings(next);
      } catch {
        // reject invalid intermediate states, e.g. a slider crossing past
        // min/max mid-drag
        return s;
      }
      return next;
    });
  }, []);

  // Refill the mobile notification queue whenever the app returns to the
  // foreground — the queue is finite (iOS caps pending notifications at
  // ~64), so a long-running app needs periodic top-ups.
  useEffect(() => {
    if (!platform || platform.id !== "capacitor") return;
    let unlisten: (() => void) | undefined;
    let cancelled = false;

    (async () => {
      const { App } = await import("@capacitor/app");
      const sub = await App.addListener("appStateChange", ({ isActive }) => {
        if (!isActive) return;
        const current = settingsRef.current;
        if (!current.enabled || current.mobileMode !== "notifications") return;
        const rng = rngRef.current;
        if (!rng) return;
        const fireTimes = planFireTimes(rng, Date.now(), NOTIFICATION_QUEUE_SIZE, current);
        platform.scheduleQueue(fireTimes).then(() => setPendingQueueCount(fireTimes.length));
      });
      if (cancelled) {
        sub.remove();
      } else {
        unlisten = () => sub.remove();
      }
    })();

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [platform]);

  return {
    platform,
    settings,
    status,
    error,
    lastFiredAt,
    pendingQueueCount,
    usesQueue: Boolean(usesQueue),
    start,
    stop,
    testPlay,
    updateSettings,
  };
}

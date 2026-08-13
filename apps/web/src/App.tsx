import { useEffect, useMemo, useState } from "react";
import { useHarikitte } from "./useHarikitte.js";
import { formatDuration, formatElapsed } from "./ui/format.js";

const MINUTE = 60_000;

/** Chrome/Edge fire `beforeinstallprompt`; Safari/Firefox never do — the
 * install button just won't appear there, which is fine. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export default function App() {
  const h = useHarikitte();
  const [now, setNow] = useState(() => Date.now());
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [autostartOn, setAutostartOn] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  useEffect(() => {
    if (h.platform?.id !== "tauri" || !h.platform.autostart) return;
    h.platform.autostart.isEnabled().then(setAutostartOn).catch(() => {});
  }, [h.platform]);

  const elapsedLabel = useMemo(() => {
    if (h.status !== "running") return null;
    if (h.usesQueue) return null; // OS-delivered — we don't see fires in real time
    if (h.lastFiredAt === null) return "Waiting for the first call…";
    return `${formatElapsed(now - h.lastFiredAt)} since the last call`;
  }, [h.status, h.usesQueue, h.lastFiredAt, now]);

  if (h.status === "loading" || !h.platform) {
    return (
      <div className="app">
        <p className="hint">Loading…</p>
      </div>
    );
  }

  const running = h.status === "running";
  const caps = h.platform.capabilities;

  return (
    <div className="app">
      <header className="header">
        <h1>ハリキっていこう！</h1>
        <p>Kitasan Black's call, whenever you least expect it.</p>
      </header>

      <section className="card status-card">
        <button
          className="toggle-button"
          data-running={running}
          onClick={() => (running ? h.stop() : h.start())}
        >
          {running ? "Stop" : "Start"}
        </button>

        {elapsedLabel && <p className="status-line">{elapsedLabel}</p>}

        {running && h.usesQueue && (
          <p className="status-line">
            <strong>{h.pendingQueueCount ?? "…"}</strong> calls queued as notifications —
            fires even if the app is closed.
          </p>
        )}

        {h.error && <p className="hint warn">{h.error}</p>}

        <button className="secondary" onClick={() => h.testPlay()}>
          Test play
        </button>
      </section>

      <section className="card">
        <RangeField
          label="Average gap"
          value={h.settings.mean}
          min={h.settings.min}
          max={h.settings.max}
          onChange={(v) => h.updateSettings({ mean: v })}
          disabled={running}
        />
        <RangeField
          label="Shortest possible gap"
          value={h.settings.min}
          min={MINUTE}
          max={h.settings.mean}
          onChange={(v) => h.updateSettings({ min: v })}
          disabled={running}
        />
        <RangeField
          label="Longest possible gap"
          value={h.settings.max}
          min={h.settings.mean}
          max={4 * 60 * MINUTE}
          onChange={(v) => h.updateSettings({ max: v })}
          disabled={running}
        />
        <div className="field">
          <div className="field-row">
            <label htmlFor="volume">Volume</label>
            <span className="value">{Math.round(h.settings.volume * 100)}%</span>
          </div>
          <input
            id="volume"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={h.settings.volume}
            onChange={(e) => h.updateSettings({ volume: Number(e.target.value) })}
          />
        </div>
        <p className="hint">
          Gaps are drawn from a truncated exponential distribution, not a plain
          uniform range — the wait is memoryless, so a long silence never makes the
          next call feel "due."
        </p>
      </section>

      {caps.scheduledNotifications && (
        <section className="card">
          <div className="field">
            <label>On this device, while backgrounded</label>
            <div className="segmented">
              <button
                data-active={h.settings.mobileMode === "notifications"}
                onClick={() => h.updateSettings({ mobileMode: "notifications" })}
                disabled={running}
              >
                Notifications
              </button>
              <button
                data-active={h.settings.mobileMode === "live"}
                onClick={() => h.updateSettings({ mobileMode: "live" })}
                disabled={running}
              >
                Live
              </button>
            </div>
          </div>
          <p className="hint">
            {h.settings.mobileMode === "notifications"
              ? "Pre-schedules the call as a notification sound — fires even if the app is swiped away, negligible battery cost. Exact timing may batch slightly under the OS's power saving."
              : "Keeps a background audio session alive for exact timing. Uses more battery and shows a persistent status indicator while active."}
          </p>
        </section>
      )}

      {caps.autostart && h.platform.autostart && (
        <section className="card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <label htmlFor="autostart">Launch at login</label>
            <input
              id="autostart"
              type="checkbox"
              checked={autostartOn}
              onChange={async (e) => {
                const on = e.target.checked;
                if (on) await h.platform!.autostart!.enable();
                else await h.platform!.autostart!.disable();
                setAutostartOn(on);
              }}
            />
          </div>
        </section>
      )}

      {h.platform.id === "web" && installPrompt && (
        <section className="card">
          <p className="hint">
            Install this as an app for offline playback and a proper icon.
          </p>
          <button
            className="secondary"
            onClick={async () => {
              await installPrompt.prompt();
              setInstallPrompt(null);
            }}
          >
            Install
          </button>
        </section>
      )}

      <p className="pill" data-active={running}>
        <span className="dot" />
        {h.platform.id} · avg {formatDuration(h.settings.mean)}
      </p>
    </div>
  );
}

function RangeField(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  const { label, value, min, max, disabled, onChange } = props;
  return (
    <div className="field">
      <div className="field-row">
        <label>{label}</label>
        <span className="value">{formatDuration(value)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={MINUTE}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

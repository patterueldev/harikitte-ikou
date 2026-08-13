/**
 * Foreground playback engine.
 *
 * The naive approach — `setTimeout(playSound, nextIntervalMs)` — falls apart
 * in a backgrounded tab: Chrome (and others) throttle timers in hidden tabs
 * to roughly once per minute, so a 20-minute wait can drift by a minute or
 * more, and a landing right on the edge of that clamp can slip an entire
 * extra throttle cycle.
 *
 * Fix, two parts:
 *
 * 1. Schedule playback on the *audio clock* via `AudioBufferSourceNode
 *    .start(when)`, not the JS timer clock. Once committed, that fire time
 *    is owned by the audio rendering thread and isn't subject to timer
 *    throttling at all.
 * 2. A coarse look-ahead loop (checked every `TICK_MS`) commits any fire
 *    time that falls within the next `LOOK_AHEAD_MS` window onto the audio
 *    clock. Even if the loop's own timer gets throttled to once a minute,
 *    the look-ahead window is wider than the throttle period, so nothing
 *    slips through uncommitted.
 *
 * On top of that, a near-silent looping buffer keeps the `AudioContext`
 * in `"running"` state. Browsers aggressively suspend audio contexts that
 * have produced only silence for a while (to save power); a context that's
 * been suspended won't honor a `start(when)` call scheduled against it.
 */

const TICK_MS = 15_000;
const LOOK_AHEAD_MS = 90_000;

export interface AudioEngineEvents {
  /** Called right after a scheduled call finishes playing. */
  onFire?: (firedAtMs: number) => void;
  /** Called whenever the engine (re)computes the next fire time. */
  onNextFireAtChange?: (nextFireAtMs: number) => void;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private gainNode: GainNode | null = null;
  private keepAliveSource: AudioBufferSourceNode | null = null;

  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private committedSource: AudioBufferSourceNode | null = null;
  private nextFireAtMs = 0;
  private running = false;

  private getNextIntervalMs: (() => number) | null = null;
  private events: AudioEngineEvents = {};

  /** True once a clip has been fetched and decoded. */
  get isLoaded(): boolean {
    return this.buffer !== null;
  }

  get isRunning(): boolean {
    return this.running;
  }

  /** Epoch ms of the next scheduled call, once running. */
  get nextFireAt(): number {
    return this.nextFireAtMs;
  }

  /**
   * Fetches and decodes the clip. Safe to call before or after `start()`;
   * `start()` awaits this if it hasn't resolved yet. Does NOT require a
   * user gesture — only creating the AudioContext does.
   */
  async load(url: string): Promise<void> {
    if (this.buffer) return;
    const ctx = this.ensureContext();
    let res: Response;
    try {
      res = await fetch(url);
    } catch (e) {
      throw new Error(
        `fetch() rejected loading the audio clip: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
    if (!res.ok) {
      throw new Error(`Failed to fetch audio clip: ${res.status} ${res.statusText}`);
    }
    const arrayBuffer = await res.arrayBuffer();
    this.buffer = await ctx.decodeAudioData(arrayBuffer);
  }

  /**
   * Must be invoked synchronously from within a user gesture handler (e.g.
   * a button's onClick) the *first* time it's called — that's what the
   * underlying `new AudioContext()` needs to be allowed to produce sound.
   */
  private ensureContext(): AudioContext {
    if (this.ctx) return this.ctx;
    const Ctor = window.AudioContext ?? (window as any).webkitAudioContext;
    const ctx: AudioContext = new Ctor();
    this.gainNode = ctx.createGain();
    this.gainNode.gain.value = 0.8;
    this.gainNode.connect(ctx.destination);
    this.ctx = ctx;
    return ctx;
  }

  setVolume(volume: number): void {
    if (this.gainNode) {
      this.gainNode.gain.value = Math.max(0, Math.min(1, volume));
    }
  }

  /**
   * Starts the scheduling loop. `getNextIntervalMs` is called each time a
   * new gap needs to be drawn — pass a closure over the core package's
   * `nextInterval(rng, bounds)` so bounds changes take effect on the very
   * next draw.
   */
  async start(
    audioUrl: string,
    getNextIntervalMs: () => number,
    events: AudioEngineEvents = {},
  ): Promise<void> {
    const ctx = this.ensureContext(); // must happen first, synchronously, in the gesture
    if (ctx.state === "suspended") await ctx.resume();
    await this.load(audioUrl);

    this.getNextIntervalMs = getNextIntervalMs;
    this.events = events;
    this.running = true;

    this.startKeepAlive();

    this.nextFireAtMs = Date.now() + getNextIntervalMs();
    this.events.onNextFireAtChange?.(this.nextFireAtMs);

    this.tick();
    this.tickTimer = setInterval(() => this.tick(), TICK_MS);
  }

  stop(): void {
    this.running = false;
    if (this.tickTimer !== null) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.committedSource) {
      try {
        this.committedSource.onended = null;
        this.committedSource.stop();
      } catch {
        // already stopped/ended — fine
      }
      this.committedSource = null;
    }
    this.stopKeepAlive();
  }

  /** Fully tears down the AudioContext. Call on unmount, not on pause. */
  dispose(): void {
    this.stop();
    void this.ctx?.close();
    this.ctx = null;
    this.buffer = null;
    this.gainNode = null;
  }

  /** Plays the clip immediately, independent of the scheduling chain. */
  async testPlay(audioUrl: string): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === "suspended") await ctx.resume();
    await this.load(audioUrl);
    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    src.connect(this.gainNode!);
    src.start();
  }

  private tick(): void {
    if (!this.running || this.committedSource) return;
    const untilFire = this.nextFireAtMs - Date.now();
    if (untilFire <= LOOK_AHEAD_MS) {
      this.commitPlayback();
    }
  }

  private commitPlayback(): void {
    const ctx = this.ctx;
    const buffer = this.buffer;
    const getNextIntervalMs = this.getNextIntervalMs;
    if (!ctx || !buffer || !getNextIntervalMs) return;

    const delaySec = Math.max(0, (this.nextFireAtMs - Date.now()) / 1000);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.gainNode!);

    const firedAt = this.nextFireAtMs;
    src.onended = () => {
      this.committedSource = null;
      this.events.onFire?.(firedAt);
    };

    src.start(ctx.currentTime + delaySec);
    this.committedSource = src;

    // Draw the following gap right away so the look-ahead loop can catch a
    // fast follow-up call too (relevant when `min` is smaller than the
    // look-ahead window).
    this.nextFireAtMs = this.nextFireAtMs + getNextIntervalMs();
    this.events.onNextFireAtChange?.(this.nextFireAtMs);
  }

  private startKeepAlive(): void {
    const ctx = this.ctx;
    if (!ctx || this.keepAliveSource) return;

    // A short buffer of very low-amplitude noise, looped. Non-zero and
    // varying (rather than pure silence/DC) so it isn't optimized away or
    // flagged as inaudible by browsers that suspend genuinely silent
    // contexts to save power.
    const durationSec = 2;
    const buf = ctx.createBuffer(1, ctx.sampleRate * durationSec, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.00005;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    // Independent near-zero gain, bypassing the user volume control, so
    // it's always inaudible regardless of the configured playback volume.
    const keepAliveGain = ctx.createGain();
    keepAliveGain.gain.value = 1;
    src.connect(keepAliveGain);
    keepAliveGain.connect(ctx.destination);
    src.start();
    this.keepAliveSource = src;
  }

  private stopKeepAlive(): void {
    if (this.keepAliveSource) {
      try {
        this.keepAliveSource.stop();
      } catch {
        // already stopped — fine
      }
      this.keepAliveSource = null;
    }
  }
}

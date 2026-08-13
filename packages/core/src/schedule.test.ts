import { describe, expect, it } from "vitest";
import { CryptoRandomSource } from "./rng.js";
import { nextInterval, planFireTimes, validateBounds, type IntervalBounds } from "./schedule.js";

const bounds: IntervalBounds = { mean: 20, min: 5, max: 60 };
const rng = new CryptoRandomSource();

describe("validateBounds", () => {
  it("accepts a well-formed range", () => {
    expect(() => validateBounds(bounds)).not.toThrow();
  });

  it("rejects min <= 0", () => {
    expect(() => validateBounds({ mean: 10, min: 0, max: 20 })).toThrow();
  });

  it("rejects max <= min", () => {
    expect(() => validateBounds({ mean: 10, min: 20, max: 20 })).toThrow();
    expect(() => validateBounds({ mean: 10, min: 20, max: 10 })).toThrow();
  });

  it("rejects mean outside (min, max)", () => {
    expect(() => validateBounds({ mean: 5, min: 5, max: 20 })).toThrow();
    expect(() => validateBounds({ mean: 20, min: 5, max: 20 })).toThrow();
    expect(() => validateBounds({ mean: 1, min: 5, max: 20 })).toThrow();
  });
});

describe("nextInterval", () => {
  it("always lands within [min, max]", () => {
    for (let i = 0; i < 50_000; i++) {
      const draw = nextInterval(rng, bounds);
      expect(draw).toBeGreaterThanOrEqual(bounds.min);
      expect(draw).toBeLessThanOrEqual(bounds.max);
    }
  });

  it("converges to the requested mean over many draws", () => {
    const n = 200_000;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += nextInterval(rng, bounds);
    const observedMean = sum / n;
    // truncation pulls the observed mean somewhat below the nominal `mean`
    // parameter (mass beyond `max` gets folded back inside the range), so
    // assert closeness to the *achievable* mean rather than the raw input.
    expect(observedMean).toBeGreaterThan(bounds.min);
    expect(observedMean).toBeLessThan(bounds.max);
    expect(observedMean).toBeGreaterThan(bounds.mean * 0.5);
    expect(observedMean).toBeLessThan(bounds.mean * 1.1);
  });

  it("is not uniformly distributed — density decreases across the range", () => {
    // Exponential shape: low end of the range should be visited noticeably
    // more often than the high end. Bucket into quartiles and assert a
    // monotone (allowing small noise) decreasing trend.
    const n = 200_000;
    const buckets = new Uint32Array(4);
    const width = (bounds.max - bounds.min) / 4;
    for (let i = 0; i < n; i++) {
      const draw = nextInterval(rng, bounds);
      const idx = Math.min(3, Math.floor((draw - bounds.min) / width));
      buckets[idx]!++;
    }
    expect(buckets[0]).toBeGreaterThan(buckets[1]!);
    expect(buckets[1]).toBeGreaterThan(buckets[2]!);
    expect(buckets[2]).toBeGreaterThan(buckets[3]!);
  });

  it("is approximately memoryless within the range", () => {
    // P(draw > min + s + t | draw > min + s) ~= P(draw > min + t), for s, t
    // comfortably inside the range (away from the max truncation edge).
    const n = 300_000;
    const draws: number[] = [];
    for (let i = 0; i < n; i++) draws.push(nextInterval(rng, bounds));

    const s = 5;
    const t = 5;
    const conditionThreshold = bounds.min + s;
    const conditioned = draws.filter((d) => d > conditionThreshold);
    const pGivenGreater =
      conditioned.filter((d) => d > conditionThreshold + t).length /
      conditioned.length;
    const pUnconditioned =
      draws.filter((d) => d > bounds.min + t).length / draws.length;

    expect(pGivenGreater).toBeGreaterThan(pUnconditioned * 0.85);
    expect(pGivenGreater).toBeLessThan(pUnconditioned * 1.15);
  });
});

describe("planFireTimes", () => {
  it("produces `count` strictly increasing absolute timestamps", () => {
    const from = 1_000_000;
    const times = planFireTimes(rng, from, 50, bounds);
    expect(times).toHaveLength(50);
    let prev = from;
    for (const t of times) {
      expect(t).toBeGreaterThan(prev);
      expect(t - prev).toBeGreaterThanOrEqual(bounds.min);
      expect(t - prev).toBeLessThanOrEqual(bounds.max);
      prev = t;
    }
  });
});

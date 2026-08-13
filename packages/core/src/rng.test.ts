import { describe, expect, it } from "vitest";
import { CryptoRandomSource, MathRandomSource, createDefaultRandomSource } from "./rng.js";

describe("CryptoRandomSource", () => {
  const rng = new CryptoRandomSource();

  it("returns floats within [0, 1)", () => {
    for (let i = 0; i < 10_000; i++) {
      const f = rng.nextFloat();
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
    }
  });

  it("never returns exactly 1", () => {
    // Exhaustive proof isn't feasible; sample heavily and also reason about
    // construction: hi*2^26+lo maxes out at (2^27-1)*2^26 + (2^26-1), which
    // is 2^53 - 1, so dividing by 2^53 always yields < 1.
    for (let i = 0; i < 50_000; i++) {
      expect(rng.nextFloat()).not.toBe(1);
    }
  });

  it("produces reasonably uniform output (chi-square-ish bucket check)", () => {
    const buckets = new Array(10).fill(0);
    const n = 100_000;
    for (let i = 0; i < n; i++) {
      const f = rng.nextFloat();
      buckets[Math.min(9, Math.floor(f * 10))]++;
    }
    const expected = n / 10;
    for (const count of buckets) {
      // generous tolerance — this just guards against a badly broken source,
      // not a rigorous statistical test
      expect(count).toBeGreaterThan(expected * 0.85);
      expect(count).toBeLessThan(expected * 1.15);
    }
  });

  it("does not repeat the same value twice in a row across many draws", () => {
    let repeats = 0;
    let prev = rng.nextFloat();
    for (let i = 0; i < 10_000; i++) {
      const next = rng.nextFloat();
      if (next === prev) repeats++;
      prev = next;
    }
    expect(repeats).toBe(0);
  });
});

describe("MathRandomSource", () => {
  it("returns floats within [0, 1)", () => {
    const rng = new MathRandomSource();
    for (let i = 0; i < 1000; i++) {
      const f = rng.nextFloat();
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
    }
  });
});

describe("createDefaultRandomSource", () => {
  it("prefers the CSPRNG when WebCrypto is available", () => {
    const source = createDefaultRandomSource();
    expect(source).toBeInstanceOf(CryptoRandomSource);
  });
});

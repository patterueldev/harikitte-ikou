import type { RandomSource } from "./rng.js";

export interface IntervalBounds {
  /** Desired average gap between calls, in ms. */
  mean: number;
  /** Hard floor on the gap, in ms. */
  min: number;
  /** Hard ceiling on the gap, in ms. */
  max: number;
}

export function validateBounds(bounds: IntervalBounds): void {
  const { mean, min, max } = bounds;
  if (!(min > 0)) throw new Error("min must be > 0");
  if (!(max > min)) throw new Error("max must be > min");
  if (!(mean > min && mean < max)) {
    throw new Error("mean must lie strictly between min and max");
  }
}

/**
 * Draws the next wait time from a truncated exponential distribution over
 * [min, max], i.e. a Poisson process clipped to a range.
 *
 * Why exponential rather than uniform: an exponential distribution is
 * memoryless — P(wait > s + t | already waited s) = P(wait > t). However
 * long the silence has already run, the remaining wait looks exactly the
 * same as it did at t=0. A uniform draw doesn't have this property: once
 * you're past the midpoint of the range, a call becomes steadily more
 * "overdue," which is a predictable tell. The exponential shape is what
 * makes "you can't anticipate it" literally true rather than just longer.
 *
 * Truncation is done via the exact inverse-CDF, not by resampling or
 * clamping. Clamping a plain exponential draw into [min, max] would pile
 * probability mass at the endpoints (every draw below min collapses onto
 * min); the inverse-CDF approach instead redistributes that mass smoothly
 * across the whole range, preserving the memoryless shape within it.
 */
export function nextInterval(
  rng: RandomSource,
  bounds: IntervalBounds,
): number {
  validateBounds(bounds);
  const { mean, min, max } = bounds;
  const lambda = 1 / mean;
  const span = 1 - Math.exp(-lambda * (max - min));
  const u = rng.nextFloat(); // [0, 1)
  return min - Math.log(1 - u * span) / lambda;
}

/**
 * Plans `count` absolute fire times (epoch ms), starting after `from`.
 * Used to pre-fill platforms that need a queue up front (e.g. mobile local
 * notifications) rather than a live in-process timer.
 */
export function planFireTimes(
  rng: RandomSource,
  from: number,
  count: number,
  bounds: IntervalBounds,
): number[] {
  const times: number[] = [];
  let t = from;
  for (let i = 0; i < count; i++) {
    t += nextInterval(rng, bounds);
    times.push(Math.round(t));
  }
  return times;
}

/**
 * Randomness sources.
 *
 * Default is `CryptoRandomSource`, backed by `crypto.getRandomValues()` — a
 * cryptographically secure PRNG. Unlike `Math.random()`, its output can't be
 * predicted from prior draws (short of a break in the underlying primitive),
 * and it needs no network round-trip, so it works identically offline, in a
 * browser tab, a Tauri webview, or a Capacitor WKWebView/Chrome shell.
 *
 * `MathRandomSource` exists only as a last-resort fallback for an exotic
 * runtime that somehow lacks WebCrypto.
 */

export interface RandomSource {
  /** Uniform random float in [0, 1). */
  nextFloat(): number;
}

/**
 * Builds a 53-bit uniform float in [0, 1) from two 32-bit CSPRNG words.
 *
 * 53 bits matches the mantissa precision of a JS `number`, so this samples
 * the full resolution `Math.random()` would, without the bias that a naive
 * `randomUint32() % n` style reduction introduces.
 */
function cryptoUnitFloat(getRandomValues: Crypto["getRandomValues"]): number {
  const words = new Uint32Array(2);
  getRandomValues(words);
  const hi = words[0]! >>> 5; // 27 bits
  const lo = words[1]! >>> 6; // 26 bits
  return (hi * 67108864 + lo) / 9007199254740992; // hi * 2^26 + lo, / 2^53
}

export class CryptoRandomSource implements RandomSource {
  private readonly crypto: Crypto;

  constructor(cryptoImpl: Crypto = globalThis.crypto) {
    if (!cryptoImpl?.getRandomValues) {
      throw new Error(
        "CryptoRandomSource: crypto.getRandomValues is unavailable in this runtime",
      );
    }
    this.crypto = cryptoImpl;
  }

  nextFloat(): number {
    return cryptoUnitFloat(this.crypto.getRandomValues.bind(this.crypto));
  }
}

/** Fallback only — used if WebCrypto is unavailable. */
export class MathRandomSource implements RandomSource {
  nextFloat(): number {
    return Math.random();
  }
}

/**
 * Returns a working RandomSource, preferring the CSPRNG and falling back to
 * Math.random only if WebCrypto genuinely isn't present.
 */
export function createDefaultRandomSource(): RandomSource {
  try {
    return new CryptoRandomSource();
  } catch {
    return new MathRandomSource();
  }
}

/**
 * Deterministic PRNG (Mulberry32) with Box-Muller Gaussian sampler.
 * Zero external dependencies.
 */

export class PRNG {
  /**
   * @param {number} [seed=20260401]
   */
  constructor(seed = 20260401) {
    this._state = seed >>> 0;
    this._hasSpare = false;
    this._spare = 0;
  }

  /**
   * Reset generator to a deterministic 32-bit unsigned seed.
   * @param {number} seed
   */
  reseed(seed) {
    this._state = seed >>> 0;
    this._hasSpare = false;
    this._spare = 0;
  }

  /**
   * Uniform float in [0, 1).
   * @returns {number}
   */
  next() {
    let t = (this._state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /**
   * Uniform float in [min, max).
   * @param {number} min
   * @param {number} max
   * @returns {number}
   */
  range(min, max) {
    return min + (max - min) * this.next();
  }

  /**
   * Standard normal N(0, 1) via Box-Muller transform.
   * @returns {number}
   */
  gaussian() {
    if (this._hasSpare) {
      this._hasSpare = false;
      return this._spare;
    }
    let u = 0;
    let v = 0;
    while (u <= 1e-12) u = this.next();
    v = this.next();
    const mag = Math.sqrt(-2.0 * Math.log(u));
    const z0 = mag * Math.cos(2.0 * Math.PI * v);
    const z1 = mag * Math.sin(2.0 * Math.PI * v);
    this._spare = z1;
    this._hasSpare = true;
    return z0;
  }

  /**
   * Normal N(mean, sigma^2).
   * @param {number} [mean=0]
   * @param {number} [sigma=1]
   * @returns {number}
   */
  normal(mean = 0, sigma = 1) {
    return mean + this.gaussian() * sigma;
  }

  /**
   * Fork a deterministic child PRNG seeded from the current stream.
   * @returns {PRNG}
   */
  fork() {
    const childSeed = (this.next() * 4294967296) >>> 0;
    return new PRNG(childSeed);
  }
}

/**
 * Convenience helper to create a seeded PRNG.
 * @param {number} [seed=20260401]
 * @returns {PRNG}
 */
export function createPRNG(seed = 20260401) {
  return new PRNG(seed);
}

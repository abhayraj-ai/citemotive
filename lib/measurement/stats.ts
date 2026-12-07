// Rates from repeated AI-answer samples, always with their uncertainty.
// AI answers vary run to run, so a single run is an anecdote, not a rate.

export type Interval = { rate: number; low: number; high: number; n: number; successes: number };

// Wilson score interval: well-behaved near 0 and 1 and for small n, unlike the
// normal approximation. z = 1.96 gives a 95% interval.
export function wilson(successes: number, n: number, z = 1.96): Interval {
  if (!Number.isInteger(successes) || !Number.isInteger(n) || n < 0 || successes < 0 || successes > n) throw new RangeError("Invalid counts");
  if (n === 0) return { rate: 0, low: 0, high: 1, n, successes };
  const p = successes / n, z2 = z * z;
  const denom = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { rate: p, low: Math.max(0, centre - half), high: Math.min(1, centre + half), n, successes };
}

// The IAB measurement framework treats programs under 50 queries as not even
// directional; below that we label results as anecdotal.
export const MIN_DIRECTIONAL_SAMPLES = 50;

export type Confidence = "anecdotal" | "directional";
export const confidenceOf = (n: number): Confidence => (n < MIN_DIRECTIONAL_SAMPLES ? "anecdotal" : "directional");

// Two intervals that overlap cannot be called different. This is deliberately
// conservative: it is a reporting rule, not a significance test.
export function clearlyDifferent(a: Interval, b: Interval): boolean {
  return a.n > 0 && b.n > 0 && (a.low > b.high || b.low > a.high);
}

export const formatInterval = (i: Interval): string =>
  i.n === 0 ? "no samples" : `${Math.round(i.rate * 100)}% (95% range ${Math.round(i.low * 100)}–${Math.round(i.high * 100)}%, n=${i.n})`;

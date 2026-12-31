/** Reject missing reads inside a cached read; never store a successful null entry.
 * The data cache stores nothing for a read that throws. The digest identifies an absent record separately from an upstream failure.
 */
const MISSING_DIGEST = "FOOTBALL_MISSING_RESULT";
export function requireFootballResult<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) {
    throw Object.assign(new Error("Football record unavailable"), {
      digest: MISSING_DIGEST,
    });
  }
  return value;
}
export async function missingAs<T, F>(read: Promise<T>, fallback: F): Promise<T | F> {
  try {
    return await read;
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error && error.digest === MISSING_DIGEST)
      return fallback;
    throw error;
  }
}

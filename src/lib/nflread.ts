/** Browser-safe validation only. Data acquisition lives in convex/nflverse/. */
export const NFL_APP_SEASONS = [2025, 2026] as const;
export const MAX_NFL_PLAYERS = 4000;
export const MAX_NFL_BYTES = 4 * 1024 * 1024;
export type NflRow = Record<string, unknown>;
export class NflError extends Error {
  readonly digest: string;
  constructor(
    public readonly code: string,
    public readonly status = 503,
  ) {
    super(
      status === 400 ? "Invalid football request." : "Football data is temporarily unavailable.",
    );
    this.name = "NflError";
    // Only a public code and status survive where production redacts a server error.
    this.digest = `FOOTBALL_ERROR:${status}:${code}`;
  }
}
export function validateNflSeason(
  season: unknown,
  currentYear = new Date().getUTCFullYear(),
): number {
  if (
    typeof season !== "number" ||
    !Number.isInteger(season) ||
    season < 1920 ||
    season > currentYear
  )
    throw new NflError("INVALID_SEASON", 400);
  return season;
}
export function parseNflSeason(params: URLSearchParams): number | undefined {
  if ([...params.keys()].some((key) => key !== "season") || params.getAll("season").length > 1)
    throw new NflError("INVALID_SEASON", 400);
  const value = params.get("season");
  if (value === null) return undefined;
  if (!/^\d{4}$/.test(value)) throw new NflError("INVALID_SEASON", 400);
  return validateNflSeason(Number(value));
}
export function nflErrorResponse(error: unknown): Response {
  const digest =
    error && typeof error === "object" && "digest" in error && typeof error.digest === "string"
      ? /^FOOTBALL_ERROR:(400|404|503):([A-Z_]{1,64})$/.exec(error.digest)
      : null;
  const safe =
    error instanceof NflError
      ? error
      : digest
        ? new NflError(digest[2], Number(digest[1]))
        : new NflError("BACKEND_UNAVAILABLE");
  return Response.json(
    { code: safe.code, message: safe.message },
    {
      status: safe.status,
      headers: {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

const PUBLISHERS = ["ESPN", "NFL.com", "nflverse"] as const;
type Publisher = (typeof PUBLISHERS)[number];
type PublicSource = { name: Publisher };
type PublicSources<T> = T extends readonly unknown[] ? PublicSource[] : PublicData<T>;

export function isPublicSourceList(value: unknown): value is PublicSource[] {
  return (
    Array.isArray(value) &&
    value.length <= PUBLISHERS.length &&
    value.every((source) => isRecord(source) && PUBLISHERS.some((name) => name === source.name))
  );
}

/** Preserve the shape of each JSON payload, including optional fields and null results. */
export type PublicData<T> = T extends object
  ? { [K in keyof T]: K extends "sources" ? PublicSources<T[K]> : PublicData<T[K]> }
  : T;

function publishers(sources: readonly unknown[]) {
  const names = new Set<Publisher>();
  for (const source of sources) {
    if (!isRecord(source) || typeof source.name !== "string") continue;
    const { name } = source;
    names.add(/espn/i.test(name) ? "ESPN" : /^nfl\.com$/i.test(name) ? "NFL.com" : "nflverse");
  }
  return [...names].map((name) => ({ name }));
}

/** Public responses credit a publisher only. Copy just the paths that contain
 * source lists, so large player and game arrays can pass through unchanged. */
export function publicSources<T>(value: T): PublicData<T>;
export function publicSources(value: unknown): unknown {
  if (Array.isArray(value)) {
    const items: readonly unknown[] = value;
    let copy: unknown[] | undefined;
    for (const [index, item] of items.entries()) {
      const next = publicSources(item);
      if (next !== item) (copy ??= items.slice())[index] = next;
    }
    return copy ?? items;
  }
  if (!isRecord(value)) return value;
  let copy: Record<string, unknown> | undefined;
  for (const key in value) {
    if (!Object.hasOwn(value, key)) continue;
    const field = value[key];
    if (field === null || typeof field !== "object") continue;
    const next =
      key === "sources" && Array.isArray(field) ? publishers(field) : publicSources(field);
    if (next !== field) (copy ??= { ...value })[key] = next;
  }
  return copy ?? value;
}

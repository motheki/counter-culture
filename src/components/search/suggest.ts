import {
  DEFAULT_SUGGEST_LIMIT,
  MAX_SUGGEST_LIMIT,
  MAX_SUGGEST_QUERY,
  MIN_SUGGEST_QUERY,
  suggestionHref,
  type SuggestLeague,
  type Suggestion,
} from "@/lib/football/search";
import { isRecord } from "@/lib/nflread";

export type { SuggestLeague, Suggestion, SuggestResponse } from "@/lib/football/search";
export const SUGGEST_DEBOUNCE_MS = 150;

const boundedLimit = (limit = DEFAULT_SUGGEST_LIMIT) =>
  Number.isFinite(limit)
    ? Math.max(1, Math.min(MAX_SUGGEST_LIMIT, Math.trunc(limit)))
    : DEFAULT_SUGGEST_LIMIT;

export function suggestUrl(query: string, league: SuggestLeague, limit?: number): string {
  const params = new URLSearchParams({
    q: query.trim().slice(0, MAX_SUGGEST_QUERY),
    league,
    limit: String(boundedLimit(limit)),
  });
  return `/api/search/suggest?${params}`;
}

const text = (value: unknown, max = 200): value is string =>
  typeof value === "string" && value.length <= max;

/** Only profile links within a league section are followed. */
export function isSuggestion(s: unknown): s is Suggestion {
  return (
    isRecord(s) &&
    (s.league === "nfl" || s.league === "college") &&
    (s.kind === "player" || s.kind === "team") &&
    text(s.id, 64) &&
    /^[\w-]+$/.test(s.id) &&
    text(s.name) &&
    s.name.length > 0 &&
    text(s.detail) &&
    (s.image === null || text(s.image, 500)) &&
    s.href === suggestionHref(s.league, s.kind, s.id)
  );
}

/**
 * Never throws: a missing endpoint, an error status, malformed JSON or a
 * network failure all read as "no suggestions". Aborts propagate so stale
 * requests are discarded by the caller.
 */
export async function fetchSuggestions(
  query: string,
  league: SuggestLeague,
  { signal, limit }: { signal?: AbortSignal; limit?: number } = {},
): Promise<Suggestion[]> {
  if (query.trim().length < MIN_SUGGEST_QUERY) return [];
  let response: Response;
  try {
    response = await fetch(suggestUrl(query, league, limit), {
      signal,
      headers: { Accept: "application/json" },
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    return [];
  }
  if (!response.ok) return [];
  try {
    const data: unknown = await response.json();
    if (!isRecord(data) || !text(data.query, MAX_SUGGEST_QUERY) || !Array.isArray(data.suggestions))
      return [];
    const suggestions: unknown[] = data.suggestions;
    return suggestions
      .slice(0, boundedLimit(limit))
      .filter(isSuggestion)
      .filter((item) => league === "all" || item.league === league);
  } catch (error) {
    if (signal?.aborted) throw error;
    return [];
  }
}

/** Where Enter goes with no suggestion chosen: the league's player search, or
 * the cross-league results page for the All scope. */
export function searchPageHref(query: string, league: SuggestLeague): string {
  const params = new URLSearchParams({ q: query.trim().slice(0, MAX_SUGGEST_QUERY) });
  const path =
    league === "college" ? "/college/players" : league === "nfl" ? "/nfl/players" : "/search";
  return `${path}?${params}`;
}

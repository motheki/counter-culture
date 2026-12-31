/** Server adapter for the cross-league typeahead. */
import { suggestConvex } from "./convex-store";
import { CFB_TAG } from "./cfb-server";
import { CROSS_SEASON_TAG, FOOTBALL_TAG } from "./football/cache-policy";
import { cached } from "./football/data-cache";
import {
  MIN_SUGGEST_QUERY,
  normalizeSearchText,
  type SuggestInput,
  type SuggestResponse,
  type SuggestLeague,
} from "./football/search";

export const SEARCH_TAG = "search";
/** Suggestions change only when a season is republished. */
export const SUGGEST_CACHE = { stale: 300, revalidate: 300, expire: 3600 };
export const SUGGEST_CACHE_CONTROL = "public, s-maxage=300, stale-while-revalidate=3600";

// Keyed by the normalized query: "A.J. Brown" and "aj brown" share an entry.
const cachedSuggestions = cached(
  "search:suggest",
  // Either league's revalidation (cross-season or college tags) refreshes it.
  () => ({ life: SUGGEST_CACHE, tags: [SEARCH_TAG, FOOTBALL_TAG, CROSS_SEASON_TAG, CFB_TAG] }),
  (q: string, league: SuggestLeague, limit: number) => suggestConvex({ q, league, limit }),
);

/** `input` must come from parseSuggestParams. Short queries never reach Convex. */
export async function getSuggestions(input: SuggestInput): Promise<SuggestResponse> {
  const normalized = normalizeSearchText(input.q);
  if (normalized.length < MIN_SUGGEST_QUERY) return { query: input.q, suggestions: [] };
  return {
    query: input.q,
    suggestions: await cachedSuggestions(normalized, input.league, input.limit),
  };
}

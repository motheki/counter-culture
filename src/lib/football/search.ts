/** Cross-league typeahead contract, shared by Convex, the Void route and the
 * client. Browser-safe: no server imports. */
import { NflError } from "../nflread";

export const SUGGEST_LEAGUES = ["all", "nfl", "college"] as const;
export type SuggestLeague = (typeof SUGGEST_LEAGUES)[number];
export type SearchLeague = Exclude<SuggestLeague, "all">;
export type SearchKind = "player" | "team";
export const MIN_SUGGEST_QUERY = 2;
export const MAX_SUGGEST_QUERY = 64;
export const DEFAULT_SUGGEST_LIMIT = 8;
export const MAX_SUGGEST_LIMIT = 12;

export type Suggestion = {
  league: SearchLeague;
  kind: SearchKind;
  /** Route id. */
  id: string;
  name: string;
  /** e.g. "QB · Buffalo Bills · 2018–2026" or "Big Ten · FBS". */
  detail: string;
  /** Headshot or logo on an allowed image host. */
  image: string | null;
  /** Profile path without a season parameter. */
  href: string;
};
export type SuggestResponse = { query: string; suggestions: Suggestion[] };
export type SuggestInput = { q: string; league: SuggestLeague; limit: number };

export function isSuggestLeague(value: unknown): value is SuggestLeague {
  return SUGGEST_LEAGUES.some((league) => league === value);
}

/** Case-, diacritic- and punctuation-insensitive text: "A.J. Brown" and
 * "aj brown" both become "aj brown"; "Ja'Marr" becomes "jamarr". */
export function normalizeSearchText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’‘`.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
export const searchTokens = (normalized: string) => normalized.split(" ").filter(Boolean);

export function suggestionHref(league: SearchLeague, kind: SearchKind, id: string): string {
  return `/${league}/${kind === "player" ? "players" : "teams"}/${encodeURIComponent(id)}`;
}

/** Validate `?q=&league=&limit=`. Unknown, repeated or malformed parameters
 * are a 400; a short query is valid and simply has no suggestions. */
export function parseSuggestParams(params: URLSearchParams): SuggestInput {
  const invalid = () => new NflError("INVALID_SEARCH", 400);
  for (const key of params.keys())
    if (!["q", "league", "limit"].includes(key) || params.getAll(key).length !== 1) throw invalid();
  const q = (params.get("q") ?? "").replace(/\s+/g, " ").trim();
  if (q.length > MAX_SUGGEST_QUERY) throw invalid();
  const league = params.get("league") ?? "all";
  if (!isSuggestLeague(league)) throw invalid();
  const rawLimit = params.get("limit");
  let limit = DEFAULT_SUGGEST_LIMIT;
  if (rawLimit !== null) {
    if (!/^\d{1,2}$/.test(rawLimit)) throw invalid();
    limit = Number(rawLimit);
    if (limit < 1 || limit > MAX_SUGGEST_LIMIT) throw invalid();
  }
  return { q, league, limit };
}

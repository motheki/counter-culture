import { createConvexNflStore } from "./convex-store";
import { NflError, publicSources, validateNflSeason } from "./nflread";
import { footballId, footballTeamId } from "./football/ids";
import { normalizePlayerSearch } from "./football/queries";
import { normalizeGamePlays } from "./football/plays";
import { isGamePlaysPage, isPlayerSearchResult } from "./nfl-contracts";
import {
  CATALOG_TAG,
  CROSS_SEASON_TAG,
  CURRENT_CACHE,
  currentFootballSeason,
  FOOTBALL_TAG,
  footballCacheEntry,
  footballCachePolicy,
  gameSeason,
} from "./football/cache-policy";
import { missingAs, requireFootballResult } from "./football/cache-result";
import { shareSnapshot } from "./football/public-cache";
import { cached, cachedBySettled } from "./football/data-cache";
import type { GamePlaysInput, PlayerSearchInput, PlayerSearchResult } from "./nfl-types";
import { spiderGroup, type SpiderGroup, type SpiderPeers } from "./football/spider";
export type {
  Coverage,
  FootballMetric,
  GameProfile,
  GamePlaysPage,
  NflDataset,
  NflDirectory,
  NflGame,
  NflPlayer,
  NflSource,
  NflTeam,
  PlayerProfile,
  PlayerSearchInput,
  PlayerSearchResult,
  TeamProfile,
} from "./nfl-types";
const store = createConvexNflStore();
const seasonArg = async (season?: number) =>
  season === undefined
    ? undefined
    : validateNflSeason(season, Number((await getFootballToday()).slice(0, 4)));

/** A profile also changes when another season of the same player or team does. */
const acrossSeasons = (season?: number) => {
  const { life, tags } = footballCacheEntry(season);
  return { life, tags: [...tags, CROSS_SEASON_TAG] };
};

// Normalize and validate BEFORE cached reads; throw for missing results inside them.
const dataset = cached("nfl:dataset", footballCacheEntry, async (season?: number) =>
  requireFootballResult(await store.getDataset(season)),
);
export async function getNflDataset(season?: number) {
  return missingAs(dataset(await seasonArg(season)), null);
}
const directory = cached(
  "nfl:directory",
  (season: number | undefined, _kind: "teams" | "games") => {
    // The season picker also depends on newly published seasons.
    const { life, tags } = footballCacheEntry(season);
    return { life, tags: [...tags, CATALOG_TAG] };
  },
  async (season: number | undefined, kind: "teams" | "games") =>
    publicSources(requireFootballResult(await store.getDirectory(season, kind))),
  (season, kind) =>
    season !== undefined && season < currentFootballSeason() && kind === "games"
      ? {
          key: `nfl:directory:${season}`,
          accepts: (value) =>
            value.season === season &&
            Array.isArray(value.games) &&
            Array.isArray(value.teams) &&
            value.teams.length > 0 &&
            Array.isArray(value.seasons),
        }
      : undefined,
);
export async function getNflDirectory(season?: number, kind: "teams" | "games" = "games") {
  if (kind !== "teams" && kind !== "games") throw new NflError("INVALID_REQUEST", 400);
  return missingAs(directory(await seasonArg(season), kind), null);
}
const seasons = cached(
  "nfl:seasons",
  () => ({ life: footballCachePolicy(), tags: [FOOTBALL_TAG, CATALOG_TAG] }),
  async () => {
    const result = await store.getAvailableSeasons();
    return requireFootballResult(result.length ? result : null);
  },
);
export async function getAvailableSeasons() {
  return missingAs(seasons(), []);
}
/** Seasons that hold a roster entry and no box scores are filled from the
 * player's published career record, which the backend reads once per player:
 * on the first visit this asks for it and reads the profile again. A profile
 * still waiting afterwards (the read failed or was held back) is kept only
 * briefly, so a later visit tries again. */
const player = cachedBySettled(
  "nfl:player",
  (_id: string, season?: number) => acrossSeasons(season).tags,
  (_id: string, season?: number) => ({ settled: acrossSeasons(season).life, open: CURRENT_CACHE }),
  (profile) => profile.careerRecord !== "unread",
  async (id: string, season?: number) => {
    const profile = requireFootballResult(await store.getPlayerProfile(id, season));
    if (profile.careerRecord !== "unread" || !(await store.readPlayerCareer(profile.player.id)))
      return profile;
    return requireFootballResult(await store.getPlayerProfile(id, season));
  },
);
export async function getPlayerProfile(id: string, season?: number) {
  const profile = await missingAs(player(footballId(id), await seasonArg(season)), null);
  if (!profile) return null;
  // How the record is filled is the server's business, not part of a profile.
  const { careerRecord: _careerRecord, ...shown } = profile;
  return shown;
}
const positionPeers = cached(
  "nfl:position-peers",
  (season: number, _group: SpiderGroup) => footballCacheEntry(season),
  async (season: number, group: SpiderGroup) =>
    requireFootballResult((await store.getPositionPeers(season, group)) as SpiderPeers | null),
);
/** Peer distributions behind a player's percentile profile; null when the
 * position has no ranked group or the season has no published statistics. */
export async function getPositionPeers(season: number, position: string) {
  const group = spiderGroup(position);
  if (!group) return null;
  // The clock is read through the cached date, which every request shares.
  return missingAs(positionPeers((await seasonArg(season))!, group), null);
}
const team = cached(
  "nfl:team",
  (_id: string, season?: number) => acrossSeasons(season),
  async (id: string, season?: number) =>
    requireFootballResult(await store.getTeamProfile(id, season)),
);
export async function getTeamProfile(id: string, season?: number) {
  return missingAs(team(footballTeamId(id), await seasonArg(season)), null);
}
const game = cached(
  "nfl:game",
  (id: string) => footballCacheEntry(gameSeason(id)),
  async (id: string) => requireFootballResult(await store.getGameProfile(id)),
);
export async function getGameProfile(id: string) {
  return missingAs(game(footballId(id)), null);
}
/** Cursor pages are snapshot-bound, on-demand reads, never persistent cache entries. */
export async function getGamePlays(input: GamePlaysInput) {
  const result = await store.getGamePlays(normalizeGamePlays(input));
  if (!isGamePlaysPage(result)) throw new NflError("INVALID_PLAY_RESPONSE");
  return result;
}
const search = cached(
  "nfl:search",
  (input: PlayerSearchInput) =>
    input.season === undefined ? acrossSeasons() : footballCacheEntry(input.season),
  async (input: PlayerSearchInput) => {
    const result = await store.searchPlayers(input);
    return requireFootballResult(result.total > 0 ? result : null);
  },
  (input) =>
    input.season === currentFootballSeason() &&
    !input.query &&
    !input.position &&
    !input.team &&
    input.limit === 25 &&
    input.offset === 0
      ? {
          key: `nfl:players:${input.season}`,
          accepts: (value) =>
            isPlayerSearchResult(value) &&
            value.players.length > 0 &&
            value.players.length <= 25 &&
            value.players.every((row) => row.season === input.season),
        }
      : undefined,
);
export async function searchPlayers(input: PlayerSearchInput): Promise<PlayerSearchResult> {
  const n = normalizePlayerSearch(input, Number((await getFootballToday()).slice(0, 4)));
  return missingAs(
    search({
      query: n.query,
      season: n.season,
      team: n.team ?? undefined,
      position: n.position ?? undefined,
      limit: n.limit,
      offset: n.offset,
    }),
    { players: [], total: 0, hasMore: false },
  );
}

export type NflLeadersInput = {
  season?: number;
  seasonType?: "REG" | "POST";
  /** Question-metric keys; default the headline set. */
  keys?: string[];
  /** Rows per category, 1–25 (default 10). */
  limit?: number;
};
const leaders = cached(
  "nfl:leaders",
  (input: NflLeadersInput) => footballCacheEntry(input.season),
  async (input: NflLeadersInput) => requireFootballResult(await store.getLeaders(input)),
);
/** Season leaderboards (qualified minimums for rates); null without the season. */
export async function getNflLeaders(input: NflLeadersInput = {}) {
  const { seasonType, keys, limit } = input;
  if (
    (seasonType !== undefined && seasonType !== "REG" && seasonType !== "POST") ||
    (keys !== undefined &&
      (!Array.isArray(keys) ||
        keys.length > 40 ||
        keys.some((key) => typeof key !== "string" || !/^[A-Za-z]{1,40}$/.test(key)))) ||
    (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 25))
  )
    throw new NflError("INVALID_REQUEST", 400);
  const season = await seasonArg(input.season);
  return missingAs(
    leaders(
      Object.fromEntries(
        Object.entries({ season, seasonType, keys, limit }).filter(([, v]) => v !== undefined),
      ) as NflLeadersInput,
    ),
    null,
  );
}

const snapshot = cached(
  "nfl:snapshot",
  () => footballCacheEntry(),
  async () => requireFootballResult(await store.getSnapshot()),
  shareSnapshot("nfl:snapshot"),
);
// Keep just the last homepage's positions as hints to overlap a leader's
// profile and percentile reads. The profile always determines the real group.
const leaderPositions = new Map<string, string>();
export function leaderPosition(id: string, season: number) {
  return leaderPositions.get(`${season}:${id}`);
}

/** Home-hub glance: latest week's results and top three of headline stats. */
export async function getNflSnapshot() {
  const result = await missingAs(snapshot(), null);
  if (result) {
    leaderPositions.clear();
    for (const category of result.leaders)
      for (const row of category.rows)
        leaderPositions.set(`${result.season}:${row.playerId}`, row.position);
  }
  return result;
}

/** The UTC date, shared for a minute so every part of a page reads the same day. */
export const getFootballToday = cached(
  "football:today",
  () => ({ life: { revalidate: 60 }, tags: [] }),
  async () => new Date().toISOString().slice(0, 10),
);

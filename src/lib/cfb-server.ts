/** Server adapter for college football. All reads live in Convex. */
import { ConvexHttpClient } from "convex/browser";
import type { FunctionArgs, FunctionReference, FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import { NflError } from "./nflread";
import { CURRENT_CACHE, HISTORICAL_CACHE } from "./football/cache-policy";
import { missingAs, requireFootballResult } from "./football/cache-result";
import { shareSnapshot } from "./football/public-cache";
import { cached, cachedBySettled } from "./football/data-cache";
import { currentCfbSeason, isCfbSeason } from "./cfb/season";
import { CFB_GROUPS } from "./cfb/metrics";
import { getFootballToday } from "./nfl-server";

export const CFB_TAG = "cfb";
const LATEST_TAG = "cfb:latest";
const seasonTag = (season: number) => `cfb:season:${season}`;
/** Completed seasons change rarely; the season in progress refreshes in minutes. */
const policy = (season?: number) =>
  season !== undefined && season < currentCfbSeason() ? HISTORICAL_CACHE : CURRENT_CACHE;

let convex: { url: string; client: ConvexHttpClient } | undefined;
async function read<Q extends FunctionReference<"query", "public">>(
  reference: Q,
  args: FunctionArgs<Q>,
): Promise<FunctionReturnType<Q>> {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url) throw new NflError("NOT_CONFIGURED");
  if (!convex || convex.url !== url) convex = { url, client: new ConvexHttpClient(url) };
  try {
    return await convex.client.query(reference, args);
  } catch {
    // Never forward Convex stack traces.
    console.error("[convex] College football query failed");
    throw new NflError("BACKEND_UNAVAILABLE");
  }
}
const seasonArg = (season?: number) => (season === undefined ? {} : { season });
// The clock is read through the cached UTC date, which every request shares.
async function validSeason(season?: number) {
  if (season !== undefined && !isCfbSeason(season, new Date(await getFootballToday())))
    throw new NflError("INVALID_SEASON", 400);
  return season;
}
function validId(id: string) {
  if (!/^\d{1,12}$/.test(id)) throw new NflError("INVALID_ID", 400);
  return id;
}
/** A read of one season, or of the latest when none is named. */
const bySeason = (season?: number) => ({
  life: policy(season),
  tags: [CFB_TAG, season === undefined ? LATEST_TAG : seasonTag(season)],
});
const latest = () => ({ life: CURRENT_CACHE, tags: [CFB_TAG, LATEST_TAG] });

// Validate BEFORE cached reads; throw for missing results inside them so a
// missing season is never stored as a successful null entry.
const seasons = cached("cfb:seasons", latest, async () => {
  const result = await read(api.cfb.seasons, {});
  return requireFootballResult(result.length ? result : null);
});
export async function getCfbSeasons() {
  return missingAs(seasons(), []);
}

const overview = cached("cfb:overview", bySeason, async (season?: number) =>
  requireFootballResult(await read(api.cfb.overview, seasonArg(season))),
);
export async function getCfbOverview(season?: number) {
  return missingAs(overview(await validSeason(season)), null);
}

const leaders = cached(
  "cfb:leaders",
  bySeason,
  async (season?: number) => requireFootballResult(await read(api.cfb.leaders, seasonArg(season))),
  (season?: number) =>
    season !== undefined && season < currentCfbSeason()
      ? {
          key: `cfb:leaders:${season}`,
          accepts: (value) =>
            value.season === season &&
            Array.isArray(value.categories) &&
            value.categories.length > 0,
        }
      : undefined,
);
export async function getCfbLeaders(season?: number) {
  return missingAs(leaders(await validSeason(season)), null);
}

const team = cached(
  "cfb:team",
  (_id: string, season?: number) => bySeason(season),
  async (id: string, season?: number) =>
    requireFootballResult(await read(api.cfb.team, { id, ...seasonArg(season) })),
);
export async function getCfbTeam(id: string, season?: number) {
  return missingAs(team(validId(id), await validSeason(season)), null);
}

const player = cached(
  "cfb:player",
  (_id: string, season?: number) => bySeason(season),
  async (id: string, season?: number) =>
    requireFootballResult(await read(api.cfb.player, { id, ...seasonArg(season) })),
);
export async function getCfbPlayer(id: string, season?: number) {
  return missingAs(player(validId(id), await validSeason(season)), null);
}

const search = cached(
  "cfb:search",
  (_query: string, season?: number) => bySeason(season),
  async (query: string, season?: number) =>
    requireFootballResult(await read(api.cfb.search, { query, ...seasonArg(season) })),
);
/** Case and surrounding whitespace do not change the result or the cache key. */
export function normalizeCfbQuery(value: string) {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase().slice(0, 64);
}
export async function searchCfb(query: string, season?: number) {
  return missingAs(search(normalizeCfbQuery(query), await validSeason(season)), null);
}

const weeks = cached(
  "cfb:weeks",
  bySeason,
  async (season?: number) => requireFootballResult(await read(api.cfb.weeks, seasonArg(season))),
  (season?: number) =>
    season !== undefined && season < currentCfbSeason()
      ? {
          key: `cfb:weeks:${season}`,
          accepts: (value) =>
            value.season === season &&
            Array.isArray(value.weeks) &&
            value.weeks.length > 0 &&
            Array.isArray(value.seeds),
        }
      : undefined,
);
/** Scoreboard weeks of a season and the current one (latest with a result). */
export async function getCfbWeeks(season?: number) {
  return missingAs(weeks(await validSeason(season)), null);
}

export type CfbScoreboardInput = {
  season?: number;
  seasonType?: "regular" | "postseason";
  week?: number;
  subdivision?: "fbs" | "fcs";
};
const scoreboard = cached(
  "cfb:scoreboard",
  (input: CfbScoreboardInput) => bySeason(input.season),
  async (input: CfbScoreboardInput) => requireFootballResult(await read(api.cfb.scoreboard, input)),
);
/** One week's games; without `week`, the current week (of `seasonType`). */
export async function getCfbScoreboard(input: CfbScoreboardInput = {}) {
  const { seasonType, week, subdivision } = input;
  if (
    (seasonType !== undefined && seasonType !== "regular" && seasonType !== "postseason") ||
    (week !== undefined && (!Number.isInteger(week) || week < 0 || week > 30)) ||
    (subdivision !== undefined && subdivision !== "fbs" && subdivision !== "fcs")
  )
    throw new NflError("INVALID_REQUEST", 400);
  const season = await validSeason(input.season);
  return missingAs(
    scoreboard(
      Object.fromEntries(
        Object.entries({ season, seasonType, week, subdivision }).filter(
          ([, v]) => v !== undefined,
        ),
      ) as CfbScoreboardInput,
    ),
    null,
  );
}

// Only the game itself tells its season, so its lifetime follows the result.
const game = cachedBySettled(
  "cfb:game",
  () => [CFB_TAG],
  { settled: HISTORICAL_CACHE, open: CURRENT_CACHE },
  (result) => policy(result.season) === HISTORICAL_CACHE,
  async (id: string) => requireFootballResult(await read(api.cfb.game, { id })),
);
/** A game with its box score; null when no published season has it. */
export async function getCfbGame(id: string) {
  return missingAs(game(validId(id)), null);
}

const playerGames = cached(
  "cfb:player-games",
  (_id: string, season: number) => bySeason(season),
  async (id: string, season: number) =>
    requireFootballResult(await read(api.cfb.playerGames, { id, season })),
);
/** A player's line in each completed game of their team's season; null when
 * the season does not hold the player. */
export async function getCfbPlayerGames(id: string, season: number) {
  return missingAs(playerGames(validId(id), (await validSeason(season))!), null);
}

const teams = cached("cfb:teams", bySeason, async (season?: number) =>
  requireFootballResult(await read(api.cfb.teams, seasonArg(season))),
);
/** Division I teams by subdivision and conference, in standings order. */
export async function getCfbTeams(season?: number) {
  return missingAs(teams(await validSeason(season)), null);
}

export type CfbPlayersInput = {
  season?: number;
  group?: string;
  teamId?: string;
  cursor?: string;
  limit?: number;
};
const players = cached(
  "cfb:players",
  (input: CfbPlayersInput) => bySeason(input.season),
  async (input: CfbPlayersInput) => requireFootballResult(await read(api.cfb.players, input)),
);
/** FBS players by production, highest first; page with `cursor`. */
export async function getCfbPlayers(input: CfbPlayersInput = {}) {
  const { group, teamId, cursor, limit } = input;
  if (
    (group !== undefined && !(CFB_GROUPS as readonly string[]).includes(group)) ||
    (cursor !== undefined && (cursor.length === 0 || cursor.length > 2048)) ||
    (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 50))
  )
    throw new NflError("INVALID_REQUEST", 400);
  const season = await validSeason(input.season);
  return missingAs(
    players(
      Object.fromEntries(
        Object.entries({
          season,
          group,
          teamId: teamId === undefined ? undefined : validId(teamId),
          cursor,
          limit,
        }).filter(([, v]) => v !== undefined),
      ) as CfbPlayersInput,
    ),
    null,
  );
}

const snapshot = cached(
  "cfb:snapshot",
  latest,
  async () => requireFootballResult(await read(api.cfb.snapshot, {})),
  shareSnapshot("cfb:snapshot"),
);
/** Home-hub glance: latest week's FBS results, AP top five, top three leaders. */
export async function getCfbSnapshot() {
  return missingAs(snapshot(), null);
}

const RECRUITING_CACHE = { stale: 300, revalidate: 3600, expire: 86400 };
const recruiting = cached(
  "cfb:recruiting",
  () => ({ life: RECRUITING_CACHE, tags: [CFB_TAG, "cfb:recruiting"] }),
  async (year?: number) =>
    requireFootballResult(await read(api.cfb.recruitingClass, year === undefined ? {} : { year })),
);
/** One recruiting class (the latest stored without `year`); null when absent. */
export async function getCfbRecruiting(year?: number) {
  if (year !== undefined && (!Number.isInteger(year) || year < 2000 || year > 2100))
    throw new NflError("INVALID_REQUEST", 400);
  return missingAs(recruiting(year), null);
}

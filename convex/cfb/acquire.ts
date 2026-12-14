"use node";
/** College football acquisition through sportsdataverse. Node actions only:
 * the package is a Convex external package and is never bundled for queries,
 * mutations or the browser. */
import sdv, { AssetFetchError, NoDataError } from "sportsdataverse";
import { currentCfbSeason } from "../../src/lib/cfb/season";
import { mapLimit } from "../sdv/client";
import { pendingBoxes, summaryBox, toColumns } from "./live_box";
import { overlayFinals, SCORE_GROUPS, scoreboardFinals, type FinalScore } from "./scoreboard";
import {
  aggregatePlayerBox,
  modelPoll,
  type CfbPoll,
  type Columns,
  type PlayerBox,
  type SeasonInput,
} from "./model";

type Row = Record<string, unknown>;

// Only the columns the model reads. A column missing from an older season's
// file comes back null-filled, which the model treats as unknown.
const SCHEDULE = [
  "game_id",
  "week",
  "season_type",
  "start_date",
  "completed",
  "neutral_site",
  "conference_game",
  "home_id",
  "home_team",
  "home_division",
  "home_conference",
  "home_points",
  "away_id",
  "away_team",
  "away_division",
  "away_conference",
  "away_points",
  "notes",
  "venue",
  "home_rank",
  "away_rank",
];
const TEAM_INFO = [
  "team_id",
  "school",
  "mascot",
  "abbreviation",
  "conference",
  "classification",
  "color",
  "alt_color",
  "venue_name",
  "city",
  "state",
];
const ESPN_TEAMS = [
  "team_id",
  "abbreviation",
  "location",
  "name",
  "color",
  "alternate_color",
  "team_logo",
];
const ROSTERS = [
  "team_id",
  "athlete_id",
  "full_name",
  "athlete_display_name",
  "position_abbreviation",
  "position_name",
  "jersey",
  "height",
  "weight",
  "experience_display_value",
  "birth_place_city",
  "birth_place_state",
  "headshot_href",
];
const PLAYER_BOX = [
  "athlete_id",
  "athlete_name",
  "team_id",
  "game_id",
  "category",
  "completions/passingAttempts",
  "passingYards",
  "passingTouchdowns",
  "interceptions",
  "rushingAttempts",
  "rushingYards",
  "rushingTouchdowns",
  "longRushing",
  "receptions",
  "receivingYards",
  "receivingTouchdowns",
  "longReception",
  "totalTackles",
  "soloTackles",
  "sacks",
  "tacklesForLoss",
  "passesDefended",
  "hurries",
  "defensiveTouchdowns",
  "interceptionYards",
  "interceptionTouchdowns",
  "fumbles",
  "fumblesLost",
  "fumblesRecovered",
  "fieldGoalsMade/fieldGoalAttempts",
  "longFieldGoalMade",
  "extraPointsMade/extraPointAttempts",
  "totalKickingPoints",
  "punts",
  "puntYards",
  "longPunt",
  "puntsInside20",
  "touchbacks",
  "kickReturns",
  "kickReturnYards",
  "kickReturnTouchdowns",
  "longKickReturn",
  "puntReturns",
  "puntReturnYards",
  "puntReturnTouchdowns",
  "longPuntReturn",
];
const TEAM_BOX = [
  "game_id",
  "team_id",
  "totalYards",
  "netPassingYards",
  "rushingYards",
  "firstDowns",
  "turnovers",
  "fumblesLost",
  "interceptions",
  "totalPenaltiesYards",
  "completionAttempts",
  "rushingAttempts",
  "thirdDownEff",
  "fourthDownEff",
  "possessionTime",
];

type Loader = (options: {
  seasons: number;
  columns: string[];
  format?: "rows" | "columns";
}) => Promise<unknown>;
const cfb = sdv.cfb as unknown as Record<string, Loader>;
const rows = async (loader: string, season: number, columns: string[]) =>
  (await cfb[loader]({ seasons: season, columns })) as Row[];

/** The AP Top 25: the final poll when the season has one, otherwise the latest
 * weekly poll — but only for the season in progress, because ESPN answers an
 * unqualified request for a past season with an arbitrary mid-season week. */
export async function acquirePoll(season: number, now: Date): Promise<CfbPoll | null> {
  const read = async (params: Record<string, number>) => {
    try {
      const page = (await (
        sdv.cfb as unknown as Record<string, (p: unknown) => Promise<unknown>>
      ).espnCfbCdnRankings(params)) as { content?: { data?: unknown } } | null;
      return modelPoll(page?.content?.data);
    } catch (error) {
      // ESPN answers a poll that does not exist with an HTML page and HTTP 200.
      // Only that is "no poll": a failed request must fail the refresh, or a
      // transient error would publish the season without its rankings.
      if (error instanceof NoDataError) return null;
      if (error instanceof AssetFetchError && error.status === 200) return null;
      throw error;
    }
  };
  const final = await read({ season, season_type: 3, week: 1 });
  if (final || season < currentCfbSeason(now)) return final;
  return read({ season });
}

/** The finished Division I games of each scoreboard day (see ./scoreboard). A
 * day without games is an empty day; a scoreboard that cannot be read fails the
 * caller, which must not take "no answer" for "no results". */
export async function acquireFinals(days: readonly string[]): Promise<Map<string, FinalScore[]>> {
  const scoreboard = (sdv.cfb as unknown as Record<string, (p: unknown) => Promise<unknown>>)
    .espnCfbScoreboard;
  const requests = days.flatMap((day) => SCORE_GROUPS.map((group) => ({ day, group })));
  const pages = await mapLimit(requests, 4, async ({ day, group }) => {
    try {
      return scoreboardFinals(await scoreboard({ dates: day, groups: group, limit: 300 }));
    } catch (error) {
      if (error instanceof NoDataError) return [];
      throw error;
    }
  });
  const finals = new Map<string, FinalScore[]>(days.map((day) => [day, []]));
  requests.forEach(({ day }, index) => finals.get(day)!.push(...pages[index]));
  return finals;
}

/** What the game summaries added to one acquisition. */
export type LiveBoxes = {
  /** Recent finished games the box score files did not cover. */
  pending: number;
  /** Those whose summary supplied a box score. */
  filled: number;
};

/** Finished games the weekly box score files do not hold yet get their box
 * score from the game's own ESPN summary (see ./live_box), added to the totals
 * and team rows in place. A summary that cannot be read or holds no box score
 * leaves its game as it was: the season is still worth publishing, and the
 * next check asks again. */
export async function fillLiveBoxes(
  schedule: Row[],
  playerBox: PlayerBox,
  teamBox: Row[],
  now: Date,
): Promise<LiveBoxes> {
  const covered = new Set<string>();
  for (const games of playerBox.teamGames.values()) for (const id of games) covered.add(id);
  const teamCovered = new Set(teamBox.map((row) => String(row.game_id)));
  const pending = pendingBoxes(schedule, covered, now);
  const summary = (sdv.cfb as unknown as Record<string, (p: unknown) => Promise<unknown>>)
    .espnCfbSummary;
  const boxes = await mapLimit(pending, 4, async (game) => {
    try {
      return { game, box: summaryBox(await summary({ event_id: game.gameId }), game) };
    } catch (error) {
      if (!(error instanceof NoDataError))
        console.warn(`[cfb] no box score for ${game.gameId}: ${String(error).slice(0, 120)}`);
      return { game, box: null };
    }
  });
  let filled = 0;
  for (const { game, box } of boxes) {
    if (!box) continue;
    aggregatePlayerBox(toColumns(box.players), playerBox);
    if (!teamCovered.has(game.gameId)) teamBox.push(...box.teams);
    filled++;
  }
  return { pending: pending.length, filled };
}

/** Download one season. Sequential on purpose, and the player box scores (by
 * far the largest table) go first: they are reduced to season totals and
 * per-game lines while nothing else is held, and the raw columns are released
 * before the rest. `finals` are results the scoreboard holds ahead of the
 * schedule file; a game they complete gets its box score from its summary. */
export async function acquireSeason(
  season: number,
  now = new Date(),
  finals: readonly FinalScore[] = [],
): Promise<SeasonInput & { live: LiveBoxes; scoreboardFinals: number }> {
  const playerBox = aggregatePlayerBox(
    (await cfb.loadCfbPlayerBox({
      seasons: season,
      columns: PLAYER_BOX,
      format: "columns",
    })) as Columns,
  );
  const published = await rows("loadCfbSchedule", season, SCHEDULE);
  if (!published.length) throw new Error("CFB_SCHEDULE_UNAVAILABLE");
  const { schedule, completed } = overlayFinals(published, finals);
  const teamInfo = await rows("loadCfbTeamInfo", season, TEAM_INFO);
  const espnTeams = await rows("loadCfbTeams", season, ESPN_TEAMS);
  const rosters = await rows("loadCfbRosters", season, ROSTERS);
  const teamBox = await rows("loadCfbTeamBox", season, TEAM_BOX);
  const live = await fillLiveBoxes(schedule, playerBox, teamBox, now);
  const poll = await acquirePoll(season, now);
  return {
    season,
    schedule,
    teamInfo,
    espnTeams,
    rosters,
    playerBox,
    teamBox,
    poll,
    live,
    scoreboardFinals: completed,
  };
}

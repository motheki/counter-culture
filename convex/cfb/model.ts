/** Pure college football season modeling. No Convex, Node or network access:
 * rows acquired through sportsdataverse go in, typed documents come out.
 *
 * Sources and why each is used:
 *  - schedule (cfbfastR/CFBD release): games, scores, season-accurate division
 *    and conference membership → records and standings.
 *  - team info (CFBD) + ESPN teams: identity, colors, logos.
 *  - ESPN rosters: biography and position. FBS programs only.
 *  - ESPN player box scores: season statistics, summed over the games that
 *    have a box score. A category a player never appears in stays absent.
 *  - ESPN team box scores: team totals.
 */
import { percentileRank } from "../../src/lib/football/percentiles";
import {
  CFB_GROUP_AXES,
  CFB_LEADERS,
  CFB_TEAM_LEADER_KEYS,
  inferGroup,
  positionGroup,
  type CfbGroup,
  type CfbMetricInput,
  type CfbStats,
} from "../../src/lib/cfb/metrics";
import type { Infer } from "convex/values";
import type {
  CfbGameBoxDoc,
  CfbGameDoc,
  CfbOverviewDoc,
  CfbPlayerDoc,
  CfbTeamDoc,
  leaderCategory,
  poll as pollValidator,
  record as recordValidator,
  scheduleGame,
  teamBoxLine,
  teamTotals,
  week as weekValidator,
} from "./schema";

/** Bump when modeled output changes for identical upstream rows. */
export const MODEL_VERSION = 2;
export const LEADER_ROWS = 15;
export const TEAM_LEADER_ROWS = 3;
/** Percentiles need a real peer population. */
export const MIN_PEERS = 10;

type Row = Record<string, unknown>;
export type Columns = Record<string, readonly unknown[] | undefined>;
type Rec = Infer<typeof recordValidator>;
type Game = Infer<typeof scheduleGame>;
type Totals = Infer<typeof teamTotals>;
type LeaderCategory = Infer<typeof leaderCategory>;
export type CfbPoll = Infer<typeof pollValidator>;

export type SeasonInput = {
  season: number;
  schedule: Row[];
  teamInfo: Row[];
  espnTeams: Row[];
  rosters: Row[];
  /** Season totals from `aggregatePlayerBox`, not the raw box-score columns. */
  playerBox: PlayerBox;
  teamBox: Row[];
  poll: CfbPoll | null;
};
export type SeasonModel = {
  season: number;
  teams: CfbTeamDoc[];
  players: CfbPlayerDoc[];
  games: CfbGameDoc[];
  boxes: CfbGameBoxDoc[];
  overview: CfbOverviewDoc;
  leaders: LeaderCategory[];
};

// ── Value coercion ──────────────────────────────────────────────────────────

/** Numbers arrive as numbers or numeric strings. Anything else is unknown. */
export function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "bigint") return Number(value);
  if (typeof value !== "string" || !/^-?\d+(?:\.\d+)?$/.test(value.trim())) return null;
  return Number(value);
}
/** "17/23" or "7-12" → [17, 23]. */
export function toPair(value: unknown): [number | null, number | null] {
  if (typeof value !== "string") return [null, null];
  const match = /^(\d+)\s*[/-]\s*(\d+)$/.exec(value.trim());
  return match ? [Number(match[1]), Number(match[2])] : [null, null];
}
function toText(value: unknown): string | null {
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}
const toId = (value: unknown) => {
  const id = toText(value);
  return id && /^\d{1,12}$/.test(id) ? id : null;
};
function toDate(value: unknown): string | null {
  const raw = value instanceof Date ? value.toISOString() : toText(value);
  if (!raw) return null;
  const time = Date.parse(raw);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}
function toColor(value: unknown): string | null {
  const hex = toText(value)?.replace(/^#/, "");
  return hex && /^[a-f\d]{6}$/i.test(hex) ? hex.toLowerCase() : null;
}
/** Only image paths the app's image optimizer is configured to load. */
function espnImage(value: unknown, path: string): string | null {
  const raw = toText(value);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" &&
      url.host === "a.espncdn.com" &&
      url.pathname.startsWith(path)
      ? url.href
      : null;
  } catch {
    return null;
  }
}
const add = (total: number | null, value: number | null) =>
  value === null ? total : (total ?? 0) + value;
const max = (best: number | null, value: number | null) =>
  value === null ? best : best === null ? value : Math.max(best, value);
const byId = (a: string, b: string) => Number(a) - Number(b) || a.localeCompare(b);

function mostCommon(counts: Map<string, number>): string | null {
  let best: string | null = null;
  let bestCount = 0;
  for (const [key, count] of counts) {
    if (count > bestCount || (count === bestCount && best !== null && key < best)) {
      best = key;
      bestCount = count;
    }
  }
  return best;
}
const bump = (counts: Map<string, number>, key: string | null) => {
  if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
};

// ── Poll ────────────────────────────────────────────────────────────────────

const teamIdOf = (entry: Row) =>
  /\/teamlogos\/ncaa\/\d+\/(\d+)\.png/.exec(toText(entry.team_logo) ?? "")?.[1] ??
  /\/id\/(\d+)(?:\/|$)/.exec(toText(entry.team_url) ?? "")?.[1] ??
  null;

/** The playoff field from the same page: the committee's seedings, 1 to the
 * size of the field. Empty until they are published, or if they are not whole. */
function modelSeeds(rankings: Row[]): NonNullable<CfbPoll["seeds"]> {
  const seedings = rankings.find(
    (entry) =>
      entry && (toNumber(entry.id) === 22 || entry.name === "College Football Playoff Seedings"),
  );
  if (!seedings || !Array.isArray(seedings.ranks)) return [];
  const seeds = (seedings.ranks as Row[])
    .map((entry) => {
      const seed = toNumber(entry.rank);
      const name = toText(entry.team_display_name);
      return seed === null || !name ? null : { seed, teamId: teamIdOf(entry), name };
    })
    .filter((entry) => entry !== null)
    .sort((a, b) => a.seed - b.seed);
  return seeds.every((entry, index) => entry.seed === index + 1) ? seeds : [];
}

/** Normalize the ESPN rankings page payload (`content.data`) to the AP Top 25,
 * with the playoff seedings when the page carries them. */
export function modelPoll(data: unknown): CfbPoll | null {
  if (!data || typeof data !== "object") return null;
  const { rankings, weekFilters } = data as {
    rankings?: unknown;
    weekFilters?: unknown;
  };
  if (!Array.isArray(rankings)) return null;
  const ap = (rankings as Row[]).find(
    (entry) => entry && (toNumber(entry.id) === 1 || entry.name === "AP Top 25"),
  );
  if (!ap || !Array.isArray(ap.ranks)) return null;
  const selected = Array.isArray(weekFilters)
    ? (weekFilters as Row[]).find((week) => week?.selected === true)
    : undefined;
  const label = toText(selected?.label) ?? "Latest";
  const ranks = (ap.ranks as Row[])
    .map((entry) => {
      const rank = toNumber(entry.rank);
      const name = toText(entry.team_display_name);
      if (rank === null || rank < 1 || !name) return null;
      const points = toNumber(entry.points);
      const previous = toNumber(entry.previous_rank);
      return {
        rank,
        teamId: teamIdOf(entry),
        name,
        record: toText(entry.formatted_record),
        // ESPN publishes 0 points for polls whose vote totals it does not hold.
        points: points !== null && points > 0 ? points : null,
        firstPlaceVotes: toNumber(entry.first_place_votes),
        previousRank: previous !== null && previous > 0 ? previous : null,
      };
    })
    .filter((entry) => entry !== null)
    .sort((a, b) => a.rank - b.rank);
  if (!ranks.length) return null;
  const seeds = modelSeeds(rankings as Row[]);
  return {
    name: "AP Top 25",
    label,
    final: /final/i.test(label),
    ranks,
    ...(seeds.length ? { seeds } : {}),
  };
}

// ── Records ─────────────────────────────────────────────────────────────────

const emptyRecord = (): Rec => ({ wins: 0, losses: 0, ties: 0 });
function tally(record: Rec, result: Game["result"]) {
  if (result === "W") record.wins++;
  else if (result === "L") record.losses++;
  else if (result === "T") record.ties++;
}
export function winPercentage(record: Rec): number | null {
  const games = record.wins + record.losses + record.ties;
  return games ? (record.wins + record.ties / 2) / games : null;
}
type Standing = {
  name: string;
  overall: Rec;
  conferenceRecord: Rec;
  pointsFor: number;
  pointsAgainst: number;
};
/** Conference record first, then overall record, then point differential. */
export function compareStandings(a: Standing, b: Standing): number {
  return (
    (winPercentage(b.conferenceRecord) ?? -1) - (winPercentage(a.conferenceRecord) ?? -1) ||
    b.conferenceRecord.wins - a.conferenceRecord.wins ||
    (winPercentage(b.overall) ?? -1) - (winPercentage(a.overall) ?? -1) ||
    b.overall.wins - a.overall.wins ||
    b.pointsFor - b.pointsAgainst - (a.pointsFor - a.pointsAgainst) ||
    a.name.localeCompare(b.name)
  );
}

type TeamDraft = {
  id: string;
  names: Map<string, number>;
  divisions: Map<string, number>;
  conferences: Map<string, number>;
  schedule: Game[];
};

export function gameResult(
  pointsFor: number | null,
  pointsAgainst: number | null,
  completed: boolean,
): Game["result"] {
  if (!completed || pointsFor === null || pointsAgainst === null) return null;
  return pointsFor > pointsAgainst ? "W" : pointsFor < pointsAgainst ? "L" : "T";
}

/** A team's records and points, over the games of its schedule that have a
 * result. Field order is the stored document's. */
export function teamRecords(schedule: readonly Game[]) {
  const overall = emptyRecord();
  const conferenceRecord = emptyRecord();
  const split = { home: emptyRecord(), away: emptyRecord(), neutral: emptyRecord() };
  let pointsFor = 0;
  let pointsAgainst = 0;
  let games = 0;
  for (const game of schedule) {
    if (!game.result) continue;
    games++;
    tally(overall, game.result);
    tally(split[game.site], game.result);
    if (game.conferenceGame) tally(conferenceRecord, game.result);
    pointsFor += game.pointsFor!;
    pointsAgainst += game.pointsAgainst!;
  }
  return { overall, conferenceRecord, ...split, pointsFor, pointsAgainst, games };
}

/** A team's line in its conference's standings. */
export const standingOf = (team: CfbTeamDoc) => ({
  teamId: team.teamId,
  name: team.name,
  abbreviation: team.abbreviation,
  logo: team.logo,
  color: team.color,
  rank: team.rank,
  overall: team.overall,
  conferenceRecord: team.conferenceRecord,
  pointsFor: team.pointsFor,
  pointsAgainst: team.pointsAgainst,
});

const SUBDIVISIONS = new Set(["fbs", "fcs"]);
type ScheduledGame = { row: Row; homeId: string; awayId: string; id: string };
const DAY_MS = 86_400_000;
const kickoff = (game: ScheduledGame) => Date.parse(toDate(game.row.start_date) ?? "");

/** Older seasons list some games twice: under a placeholder id, under a second
 * id for the same opponent, or under another school's id altogether. No team
 * plays twice in 36 hours, so two results that share a team and its exact score
 * inside that window are one game. Keep the listing that has box scores, then
 * the one whose teams are both Division I, then the newer id. */
export function dedupeGames(
  games: ScheduledGame[],
  boxGameIds: ReadonlySet<string>,
): ScheduledGame[] {
  const divisionOne = (game: ScheduledGame) =>
    ["home_division", "away_division"].filter((side) =>
      SUBDIVISIONS.has(toText(game.row[side])?.toLowerCase() ?? ""),
    ).length;
  const better = (a: ScheduledGame, b: ScheduledGame) =>
    Number(boxGameIds.has(a.id)) - Number(boxGameIds.has(b.id)) ||
    divisionOne(a) - divisionOne(b) ||
    Number(a.id) - Number(b.id);
  const slots: { game: ScheduledGame }[] = [];
  const byTeamScore = new Map<string, { game: ScheduledGame }[]>();
  for (const game of games) {
    const home = toNumber(game.row.home_points);
    const away = toNumber(game.row.away_points);
    if (home === null || away === null) {
      slots.push({ game });
      continue;
    }
    const keys = [`${game.homeId}|${home}|${away}`, `${game.awayId}|${away}|${home}`];
    const twin = keys
      .flatMap((key) => byTeamScore.get(key) ?? [])
      .find((slot) => Math.abs(kickoff(slot.game) - kickoff(game)) <= 1.5 * DAY_MS);
    const slot = twin ?? { game };
    if (!twin) slots.push(slot);
    else if (better(game, twin.game) > 0) twin.game = game;
    for (const key of keys) {
      const entries = byTeamScore.get(key);
      if (!entries) byTeamScore.set(key, [slot]);
      else if (!entries.includes(slot)) entries.push(slot);
    }
  }
  return slots.map((slot) => slot.game);
}

const TITLE_GAME = /championship|title game/i;
const independent = (conference: string) => /independent|unaffiliated/i.test(conference);

/** Regular-season games that count toward the conference record.
 *
 * The source flag is necessary (it knows about non-conference meetings between
 * league members) but not sufficient: early seasons flag unrelated games, and
 * most seasons flag the conference championship, which standings exclude. A
 * title game is recognized by its label, or as the conference's last flagged
 * game when it stands alone at least five days after every other one and is an
 * extra game for both teams (`regularGames` above the conference median). */
export function conferenceGameIds(
  ordered: ScheduledGame[],
  conferenceOf: (teamId: string) => string,
  regularGames: ReadonlyMap<string, number>,
): Set<string> {
  const byConference = new Map<string, ScheduledGame[]>();
  for (const game of ordered) {
    const conference = conferenceOf(game.homeId);
    if (
      game.row.conference_game !== true ||
      toText(game.row.season_type) === "postseason" ||
      conference !== conferenceOf(game.awayId) ||
      independent(conference) ||
      TITLE_GAME.test(toText(game.row.notes) ?? "")
    )
      continue;
    const games = byConference.get(conference);
    if (games) games.push(game);
    else byConference.set(conference, [game]);
  }
  const ids = new Set<string>();
  for (const games of byConference.values()) {
    const last = games.at(-1)!;
    const previous = games.at(-2);
    const lastKickoff = kickoff(last);
    const members = [...new Set(games.flatMap((game) => [game.homeId, game.awayId]))]
      .map((id) => regularGames.get(id) ?? 0)
      .sort((a, b) => a - b);
    const median = members[Math.floor((members.length - 1) / 2)] ?? 0;
    const title =
      previous !== undefined &&
      new Date(lastKickoff).getUTCMonth() >= 10 &&
      lastKickoff - kickoff(previous) >= 5 * DAY_MS &&
      (regularGames.get(last.homeId) ?? 0) > median &&
      (regularGames.get(last.awayId) ?? 0) > median;
    for (const game of title ? games.slice(0, -1) : games) ids.add(game.id);
  }
  return ids;
}

// ── Player box scores ───────────────────────────────────────────────────────

type PlayerDraft = {
  name: string | null;
  games: Set<string>;
  teamGames: Map<string, Set<string>>;
  stats: CfbStats;
};
/** One player's line in one game. */
export type GameLine = { name: string | null; stats: CfbStats };
/** Player box scores reduced to season totals, for every team that has any. */
export type PlayerBox = {
  players: Map<string, PlayerDraft>;
  /** Games with a box score, by team. */
  teamGames: Map<string, Set<string>>;
  /** Per-game lines: `${gameId}|${teamId}` → player id → line. */
  lines: Map<string, Map<string, GameLine>>;
};

type Field = [target: string, column: string, combine?: "max"];
type Pair = [made: string, attempted: string, column: string];
const CATEGORY_FIELDS: Record<
  string,
  {
    key: keyof CfbStats;
    fields: Field[];
    pairs?: Pair[];
    empty: Record<string, null>;
  }
> = {
  passing: {
    key: "passing",
    pairs: [["cmp", "att", "completions/passingAttempts"]],
    fields: [
      ["yds", "passingYards"],
      ["td", "passingTouchdowns"],
      ["int", "interceptions"],
    ],
    empty: { cmp: null, att: null, yds: null, td: null, int: null },
  },
  rushing: {
    key: "rushing",
    fields: [
      ["att", "rushingAttempts"],
      ["yds", "rushingYards"],
      ["td", "rushingTouchdowns"],
      ["long", "longRushing", "max"],
    ],
    empty: { att: null, yds: null, td: null, long: null },
  },
  receiving: {
    key: "receiving",
    fields: [
      ["rec", "receptions"],
      ["yds", "receivingYards"],
      ["td", "receivingTouchdowns"],
      ["long", "longReception", "max"],
    ],
    empty: { rec: null, yds: null, td: null, long: null },
  },
  defensive: {
    key: "defense",
    fields: [
      ["tackles", "totalTackles"],
      ["solo", "soloTackles"],
      ["sacks", "sacks"],
      ["tfl", "tacklesForLoss"],
      ["pd", "passesDefended"],
      ["hurries", "hurries"],
      ["td", "defensiveTouchdowns"],
    ],
    empty: {
      tackles: null,
      solo: null,
      sacks: null,
      tfl: null,
      pd: null,
      hurries: null,
      td: null,
    },
  },
  interceptions: {
    key: "interceptions",
    fields: [
      ["int", "interceptions"],
      ["yds", "interceptionYards"],
      ["td", "interceptionTouchdowns"],
    ],
    empty: { int: null, yds: null, td: null },
  },
  fumbles: {
    key: "fumbles",
    fields: [
      ["fum", "fumbles"],
      ["lost", "fumblesLost"],
      ["rec", "fumblesRecovered"],
    ],
    empty: { fum: null, lost: null, rec: null },
  },
  kicking: {
    key: "kicking",
    pairs: [
      ["fgm", "fga", "fieldGoalsMade/fieldGoalAttempts"],
      ["xpm", "xpa", "extraPointsMade/extraPointAttempts"],
    ],
    fields: [
      ["long", "longFieldGoalMade", "max"],
      ["pts", "totalKickingPoints"],
    ],
    empty: {
      fgm: null,
      fga: null,
      long: null,
      xpm: null,
      xpa: null,
      pts: null,
    },
  },
  punting: {
    key: "punting",
    fields: [
      ["punts", "punts"],
      ["yds", "puntYards"],
      ["long", "longPunt", "max"],
      ["in20", "puntsInside20"],
      ["tb", "touchbacks"],
    ],
    empty: { punts: null, yds: null, long: null, in20: null, tb: null },
  },
  kickReturns: {
    key: "kickReturns",
    fields: [
      ["ret", "kickReturns"],
      ["yds", "kickReturnYards"],
      ["td", "kickReturnTouchdowns"],
      ["long", "longKickReturn", "max"],
    ],
    empty: { ret: null, yds: null, td: null, long: null },
  },
  puntReturns: {
    key: "puntReturns",
    fields: [
      ["ret", "puntReturns"],
      ["yds", "puntReturnYards"],
      ["td", "puntReturnTouchdowns"],
      ["long", "longPuntReturn", "max"],
    ],
    empty: { ret: null, yds: null, td: null, long: null },
  },
};

/** Sum per-game box-score lines into season totals. Acquisition calls this as
 * soon as the box scores are downloaded so the raw columns, by far the largest
 * table, can be released before anything else is loaded. `into` adds more
 * games to totals already made, which must not hold those games.
 * ESPN's negative-id "Team" lines are not players and are skipped. */
type Category = (typeof CATEGORY_FIELDS)[string];
function accumulate(stats: CfbStats, category: Category, box: Columns, i: number) {
  const totals = ((stats as Record<string, Record<string, number | null>>)[category.key] ??= {
    ...category.empty,
  });
  for (const [made, attempted, column] of category.pairs ?? []) {
    const [m, a] = toPair(box[column]?.[i]);
    totals[made] = add(totals[made], m);
    totals[attempted] = add(totals[attempted], a);
  }
  for (const [target, column, combine] of category.fields) {
    const value = toNumber(box[column]?.[i]);
    totals[target] = combine === "max" ? max(totals[target], value) : add(totals[target], value);
  }
}

export function aggregatePlayerBox(
  box: Columns,
  into: PlayerBox = { players: new Map(), teamGames: new Map(), lines: new Map() },
): PlayerBox {
  const { players, teamGames, lines } = into;
  const ids = box.athlete_id ?? [];
  for (let i = 0; i < ids.length; i++) {
    const teamId = toId(box.team_id?.[i]);
    const gameId = toId(box.game_id?.[i]);
    if (!teamId || !gameId) continue;
    let games = teamGames.get(teamId);
    if (!games) teamGames.set(teamId, (games = new Set()));
    games.add(gameId);
    const playerId = toId(ids[i]);
    const category = CATEGORY_FIELDS[toText(box.category?.[i]) ?? ""];
    if (!playerId || !category) continue;
    let player = players.get(playerId);
    if (!player) {
      players.set(
        playerId,
        (player = {
          name: null,
          games: new Set(),
          teamGames: new Map(),
          stats: {},
        }),
      );
    }
    player.name ??= toText(box.athlete_name?.[i]);
    player.games.add(gameId);
    let appearances = player.teamGames.get(teamId);
    if (!appearances) player.teamGames.set(teamId, (appearances = new Set()));
    appearances.add(gameId);
    accumulate(player.stats, category, box, i);
    const key = `${gameId}|${teamId}`;
    let side = lines.get(key);
    if (!side) lines.set(key, (side = new Map()));
    let line = side.get(playerId);
    if (!line) side.set(playerId, (line = { name: toText(box.athlete_name?.[i]), stats: {} }));
    accumulate(line.stats, category, box, i);
  }
  return into;
}

// ── Team box scores ─────────────────────────────────────────────────────────

function aggregateTeamBox(rows: Row[], teams: ReadonlySet<string>): Map<string, Totals> {
  const byGame = new Map<string, Row[]>();
  for (const row of rows) {
    const gameId = toId(row.game_id);
    if (!gameId) continue;
    const sides = byGame.get(gameId);
    if (sides) sides.push(row);
    else byGame.set(gameId, [row]);
  }
  const totals = new Map<string, Totals>();
  for (const sides of byGame.values()) {
    for (const row of sides) {
      const teamId = toId(row.team_id);
      if (!teamId || !teams.has(teamId)) continue;
      let t = totals.get(teamId);
      if (!t) {
        totals.set(
          teamId,
          (t = {
            games: 0,
            totalYards: null,
            passYards: null,
            rushYards: null,
            firstDowns: null,
            turnovers: null,
            penalties: null,
            penaltyYards: null,
            thirdDownConversions: null,
            thirdDownAttempts: null,
            yardsAllowed: null,
            passYardsAllowed: null,
            rushYardsAllowed: null,
            takeaways: null,
          }),
        );
      }
      t.games++;
      t.totalYards = add(t.totalYards, toNumber(row.totalYards));
      t.passYards = add(t.passYards, toNumber(row.netPassingYards));
      t.rushYards = add(t.rushYards, toNumber(row.rushingYards));
      t.firstDowns = add(t.firstDowns, toNumber(row.firstDowns));
      t.turnovers = add(t.turnovers, toNumber(row.turnovers));
      const [penalties, penaltyYards] = toPair(row.totalPenaltiesYards);
      t.penalties = add(t.penalties, penalties);
      t.penaltyYards = add(t.penaltyYards, penaltyYards);
      const [conversions, attempts] = toPair(row.thirdDownEff);
      t.thirdDownConversions = add(t.thirdDownConversions, conversions);
      t.thirdDownAttempts = add(t.thirdDownAttempts, attempts);
      const opponent = sides.length === 2 ? sides.find((side) => side !== row) : undefined;
      if (opponent) {
        t.yardsAllowed = add(t.yardsAllowed, toNumber(opponent.totalYards));
        t.passYardsAllowed = add(t.passYardsAllowed, toNumber(opponent.netPassingYards));
        t.rushYardsAllowed = add(t.rushYardsAllowed, toNumber(opponent.rushingYards));
        t.takeaways = add(t.takeaways, toNumber(opponent.turnovers));
      }
    }
  }
  for (const t of totals.values()) {
    // Older box scores print "0-0" when penalties were not recorded.
    if (t.penalties === 0 && t.penaltyYards === 0) t.penalties = t.penaltyYards = null;
  }
  return totals;
}

type BoxLine = Infer<typeof teamBoxLine>;
/** Each team's line in each game: `${gameId}|${teamId}` → line. */
function teamBoxLines(rows: Row[]): Map<string, BoxLine> {
  const lines = new Map<string, BoxLine>();
  for (const row of rows) {
    const gameId = toId(row.game_id);
    const teamId = toId(row.team_id);
    if (!gameId || !teamId) continue;
    const [penalties, penaltyYards] = toPair(row.totalPenaltiesYards);
    const [completions, passAttempts] = toPair(row.completionAttempts);
    const [thirdDownConversions, thirdDownAttempts] = toPair(row.thirdDownEff);
    const [fourthDownConversions, fourthDownAttempts] = toPair(row.fourthDownEff);
    // Older box scores print "0-0" when penalties were not recorded.
    const unrecorded = penalties === 0 && penaltyYards === 0;
    lines.set(`${gameId}|${teamId}`, {
      totalYards: toNumber(row.totalYards),
      passYards: toNumber(row.netPassingYards),
      rushYards: toNumber(row.rushingYards),
      firstDowns: toNumber(row.firstDowns),
      turnovers: toNumber(row.turnovers),
      fumblesLost: toNumber(row.fumblesLost),
      interceptions: toNumber(row.interceptions),
      penalties: unrecorded ? null : penalties,
      penaltyYards: unrecorded ? null : penaltyYards,
      completions,
      passAttempts,
      rushAttempts: toNumber(row.rushingAttempts),
      thirdDownConversions,
      thirdDownAttempts,
      fourthDownConversions,
      fourthDownAttempts,
      possession: /^\d{1,2}:\d{2}$/.test(toText(row.possessionTime) ?? "")
        ? toText(row.possessionTime)
        : null,
    });
  }
  return lines;
}

/** Comparable season production for ordering a players browse: 25 passing
 * yards, 10 rushing or receiving yards, two tackles, half a sack, a third of
 * an interception or six kicking points each count as one. */
export function cfbProduction(stats: CfbStats): number {
  const units =
    (stats.passing?.yds ?? 0) / 25 +
    (stats.rushing?.yds ?? 0) / 10 +
    (stats.receiving?.yds ?? 0) / 10 +
    (stats.defense?.tackles ?? 0) / 2 +
    (stats.defense?.sacks ?? 0) * 2 +
    (stats.interceptions?.int ?? 0) * 3 +
    (stats.kicking?.pts ?? 0) / 6;
  return Number.isFinite(units) && units > 0 ? Math.round(units * 10) / 10 : 0;
}

type Week = Infer<typeof weekValidator>;
/** Regular-season weeks in order, then the postseason. */
export function scoreboardWeeks(games: CfbGameDoc[]): Week[] {
  const weeks = new Map<string, Week>();
  for (const game of games) {
    if (game.week === null) continue;
    const key = `${game.seasonType}|${game.week}`;
    let entry = weeks.get(key);
    if (!entry)
      weeks.set(
        key,
        (entry = {
          seasonType: game.seasonType,
          week: game.week,
          games: 0,
          completed: 0,
          start: null,
          end: null,
        }),
      );
    entry.games++;
    if (game.completed) entry.completed++;
    if (game.date && (!entry.start || game.date < entry.start)) entry.start = game.date;
    if (game.date && (!entry.end || game.date > entry.end)) entry.end = game.date;
  }
  return [...weeks.values()].sort(
    (a, b) =>
      Number(a.seasonType === "postseason") - Number(b.seasonType === "postseason") ||
      a.week - b.week,
  );
}

// ── Season ──────────────────────────────────────────────────────────────────

export function modelSeason(input: SeasonInput): SeasonModel {
  const info = new Map<string, Row>();
  for (const row of input.teamInfo) {
    const id = toId(row.team_id);
    if (id) info.set(id, row);
  }
  const espn = new Map<string, Row>();
  for (const row of input.espnTeams) {
    const id = toId(row.team_id);
    if (id) espn.set(id, row);
  }

  // Pass 1: every team that appears in the schedule, with its membership votes.
  const drafts = new Map<string, TeamDraft>();
  const draft = (id: string) => {
    let entry = drafts.get(id);
    if (!entry) {
      drafts.set(
        id,
        (entry = {
          id,
          names: new Map(),
          divisions: new Map(),
          conferences: new Map(),
          schedule: [],
        }),
      );
    }
    return entry;
  };
  const boxGameIds = new Set<string>();
  for (const played of input.playerBox.teamGames.values())
    for (const id of played) boxGameIds.add(id);
  // A team box score without player lines still marks a game as recorded.
  for (const key of teamBoxLines(input.teamBox).keys()) boxGameIds.add(key.split("|")[0]);
  const games = dedupeGames(
    input.schedule
      .map((row) => ({
        row,
        homeId: toId(row.home_id),
        awayId: toId(row.away_id),
        id: toId(row.game_id),
      }))
      .filter((game): game is ScheduledGame => !!game.id && !!game.homeId && !!game.awayId),
    boxGameIds,
  );
  for (const { row, homeId, awayId } of games) {
    for (const [id, side] of [
      [homeId, "home"],
      [awayId, "away"],
    ] as const) {
      const entry = draft(id);
      bump(entry.names, toText(row[`${side}_team`]));
      bump(entry.divisions, toText(row[`${side}_division`])?.toLowerCase() ?? null);
      bump(entry.conferences, toText(row[`${side}_conference`]));
    }
  }
  const subdivisionOf = (entry: TeamDraft) =>
    toText(info.get(entry.id)?.classification)?.toLowerCase() ?? mostCommon(entry.divisions);
  const included = new Map<string, "fbs" | "fcs">();
  for (const entry of drafts.values()) {
    const subdivision = subdivisionOf(entry);
    if (subdivision && SUBDIVISIONS.has(subdivision))
      included.set(entry.id, subdivision as "fbs" | "fcs");
  }
  const nameOf = (id: string) =>
    toText(info.get(id)?.school) ??
    mostCommon(drafts.get(id)?.names ?? new Map()) ??
    toText(espn.get(id)?.location) ??
    `Team ${id}`;

  const conferenceOf = (id: string) =>
    toText(info.get(id)?.conference) ??
    mostCommon(drafts.get(id)?.conferences ?? new Map()) ??
    "Unaffiliated";

  // Pass 2: each included team's schedule, from its own point of view.
  const ordered = [...games].sort(
    (a, b) =>
      (toDate(a.row.start_date) ?? "").localeCompare(toDate(b.row.start_date) ?? "") ||
      byId(a.id, b.id),
  );
  const regularGames = new Map<string, number>();
  for (const { row, homeId, awayId } of ordered) {
    if (
      row.completed !== true ||
      toText(row.season_type) === "postseason" ||
      toNumber(row.home_points) === null ||
      toNumber(row.away_points) === null
    )
      continue;
    for (const id of [homeId, awayId]) regularGames.set(id, (regularGames.get(id) ?? 0) + 1);
  }
  const conferenceGames = conferenceGameIds(
    ordered.filter(({ homeId, awayId }) => included.has(homeId) && included.has(awayId)),
    conferenceOf,
    regularGames,
  );
  const fbsGames = new Set<string>();
  for (const { row, homeId, awayId, id } of ordered) {
    const completed = row.completed === true;
    const homePoints = toNumber(row.home_points);
    const awayPoints = toNumber(row.away_points);
    const seasonType = toText(row.season_type) === "postseason" ? "postseason" : "regular";
    const neutral = row.neutral_site === true;
    if (
      completed &&
      homePoints !== null &&
      awayPoints !== null &&
      (included.get(homeId) === "fbs" || included.get(awayId) === "fbs")
    )
      fbsGames.add(id);
    for (const home of [true, false]) {
      const teamId = home ? homeId : awayId;
      if (!included.has(teamId)) continue;
      const opponentId = home ? awayId : homeId;
      const pointsFor = completed ? (home ? homePoints : awayPoints) : null;
      const pointsAgainst = completed ? (home ? awayPoints : homePoints) : null;
      draft(teamId).schedule.push({
        gameId: id,
        date: toDate(row.start_date),
        week: toNumber(row.week),
        seasonType,
        site: neutral ? "neutral" : home ? "home" : "away",
        opponentId,
        opponent: nameOf(opponentId),
        opponentLinked: included.has(opponentId),
        rank: toNumber(row[home ? "home_rank" : "away_rank"]),
        opponentRank: toNumber(row[home ? "away_rank" : "home_rank"]),
        completed,
        pointsFor,
        pointsAgainst,
        result: gameResult(pointsFor, pointsAgainst, completed),
        conferenceGame: conferenceGames.has(id),
        notes: toText(row.notes),
      });
    }
  }

  const fbs = new Set([...included].filter(([, s]) => s === "fbs").map(([id]) => id));
  // Player statistics are published for FBS programs only: FCS teams appear in
  // box scores just for their games against FBS opponents.
  const box = {
    players: input.playerBox.players,
    teamGames: new Map([...input.playerBox.teamGames].filter(([teamId]) => fbs.has(teamId))),
  };
  const teamTotalsById = aggregateTeamBox(input.teamBox, new Set(included.keys()));
  const pollRank = new Map<string, number>();
  for (const entry of input.poll?.ranks ?? [])
    if (entry.teamId) pollRank.set(entry.teamId, entry.rank);

  // ── Players (FBS programs) ────────────────────────────────────────────────
  const rosterRows = new Map<string, Row[]>();
  for (const row of input.rosters) {
    const playerId = toId(row.athlete_id);
    const teamId = toId(row.team_id);
    if (!playerId || !teamId || !fbs.has(teamId)) continue;
    const rows = rosterRows.get(playerId);
    if (rows) rows.push(row);
    else rosterRows.set(playerId, [row]);
  }
  const players: CfbPlayerDoc[] = [];
  const inputs = new Map<string, CfbMetricInput>();
  for (const playerId of [...new Set([...rosterRows.keys(), ...box.players.keys()])].sort(byId)) {
    const line = box.players.get(playerId);
    const listed = rosterRows.get(playerId) ?? [];
    // A player's team is where the box scores place them; the roster is the fallback.
    const boxTeam = [...(line?.teamGames ?? [])].sort(
      (a, b) => b[1].size - a[1].size || byId(a[0], b[0]),
    )[0]?.[0];
    const stat = boxTeam !== undefined && fbs.has(boxTeam) ? line : undefined;
    const teamId = stat
      ? boxTeam
      : toId([...listed].sort((a, b) => byId(toId(a.team_id)!, toId(b.team_id)!))[0]?.team_id);
    if (!teamId) continue;
    const roster = listed.find((row) => toId(row.team_id) === teamId) ?? listed[0];
    const name =
      toText(roster?.full_name) ?? toText(roster?.athlete_display_name) ?? stat?.name ?? null;
    if (!name) continue;
    const position = toText(roster?.position_abbreviation);
    const known = position && position !== "-" ? position.toUpperCase() : null;
    const stats = stat?.stats ?? {};
    const listedGroup = positionGroup(known);
    const group: CfbGroup | null = listedGroup ?? inferGroup(stats);
    const hometown = [toText(roster?.birth_place_city), toText(roster?.birth_place_state)]
      .filter(Boolean)
      .join(", ");
    const height = toNumber(roster?.height);
    const weight = toNumber(roster?.weight);
    const metric: CfbMetricInput = {
      stats,
      games: stat?.games.size ?? 0,
      teamGames: box.teamGames.get(teamId)?.size ?? 0,
    };
    inputs.set(playerId, metric);
    players.push({
      playerId,
      name,
      teamId,
      team: nameOf(teamId),
      position: known,
      positionName: known ? toText(roster?.position_name) : null,
      group,
      groupInferred: group !== null && listedGroup === null,
      jersey: toText(roster?.jersey),
      // Rosters use 0 for an unknown measurement.
      height: height !== null && height > 0 ? height : null,
      weight: weight !== null && weight > 0 ? weight : null,
      classYear: toText(roster?.experience_display_value),
      hometown: hometown || null,
      headshot: espnImage(roster?.headshot_href, "/i/headshots/college-football/"),
      games: metric.games,
      teamGames: metric.teamGames,
      stats,
      spider: [],
      peers: 0,
      production: cfbProduction(stats),
    });
  }

  // Percentiles: same season, same position group, players with production.
  const groups = new Map<string, CfbPlayerDoc[]>();
  for (const player of players) {
    if (!player.group || player.games === 0) continue;
    const peers = groups.get(player.group);
    if (peers) peers.push(player);
    else groups.set(player.group, [player]);
  }
  for (const [group, peers] of groups) {
    const axes = CFB_GROUP_AXES[group as CfbGroup] ?? [];
    const columns = axes.map((axis) => {
      const values = peers.map((player) => axis.value(inputs.get(player.playerId)!));
      const population = values.filter(
        (value, i): value is number =>
          value !== null &&
          Number.isFinite(value) &&
          (axis.qualifies?.(inputs.get(peers[i].playerId)!) ?? true),
      );
      return { axis, values, population };
    });
    peers.forEach((player, i) => {
      player.peers = peers.length;
      player.spider = columns.map(({ axis, values, population }) => {
        const value = values[i];
        const ranked =
          value !== null &&
          Number.isFinite(value) &&
          population.length >= MIN_PEERS &&
          (axis.qualifies?.(inputs.get(player.playerId)!) ?? true);
        const rank = ranked ? percentileRank(population, value) : null;
        return {
          key: axis.key,
          value: value !== null && Number.isFinite(value) ? value : null,
          percentile: rank === null ? null : axis.higherIsBetter ? rank : 100 - rank,
        };
      });
    });
  }

  // ── Leaders ───────────────────────────────────────────────────────────────
  const leaderRows = (pool: CfbPlayerDoc[], limit: number, positiveOnly: boolean) =>
    CFB_LEADERS.map((definition) => ({
      key: definition.key,
      label: definition.label,
      format: definition.format,
      minimum: definition.minimum ?? null,
      rows: pool
        .map((player) => {
          const metric = inputs.get(player.playerId)!;
          const value = metric.games > 0 ? definition.value(metric) : null;
          if (value === null || !Number.isFinite(value)) return null;
          if (definition.qualifies && !definition.qualifies(metric)) return null;
          if (positiveOnly && value <= 0) return null;
          return {
            playerId: player.playerId,
            name: player.name,
            teamId: player.teamId,
            team: player.team,
            position: player.position,
            games: player.games,
            value,
          };
        })
        .filter((row) => row !== null)
        .sort(
          (a, b) =>
            b.value - a.value || a.name.localeCompare(b.name) || byId(a.playerId, b.playerId),
        )
        .slice(0, limit),
    }));
  const leaders = leaderRows(players, LEADER_ROWS, false).filter(
    (category) => category.rows.length,
  );
  const playersByTeam = new Map<string, CfbPlayerDoc[]>();
  for (const player of players) {
    const roster = playersByTeam.get(player.teamId);
    if (roster) roster.push(player);
    else playersByTeam.set(player.teamId, [player]);
  }

  // ── Teams ─────────────────────────────────────────────────────────────────
  const teams: CfbTeamDoc[] = [...included.keys()].sort(byId).map((teamId) => {
    const entry = drafts.get(teamId)!;
    const meta = info.get(teamId);
    const site = espn.get(teamId);
    const totals = teamTotalsById.get(teamId) ?? null;
    const subdivision = included.get(teamId)!;
    const location = [toText(meta?.city), toText(meta?.state)].filter(Boolean).join(", ");
    return {
      teamId,
      name: nameOf(teamId),
      mascot: toText(meta?.mascot) ?? toText(site?.name),
      abbreviation: toText(meta?.abbreviation) ?? toText(site?.abbreviation),
      logo: espnImage(site?.team_logo, "/i/teamlogos/ncaa/"),
      color: toColor(meta?.color) ?? toColor(site?.color),
      alternateColor: toColor(meta?.alt_color) ?? toColor(site?.alternate_color),
      subdivision,
      conference: conferenceOf(teamId),
      venue: toText(meta?.venue_name),
      location: location || null,
      rank: pollRank.get(teamId) ?? null,
      ...teamRecords(entry.schedule),
      boxScoreGames: box.teamGames.get(teamId)?.size ?? 0,
      schedule: entry.schedule,
      totals,
      leaders:
        subdivision === "fbs"
          ? leaderRows(playersByTeam.get(teamId) ?? [], TEAM_LEADER_ROWS, true).filter(
              (category) => CFB_TEAM_LEADER_KEYS.includes(category.key) && category.rows.length,
            )
          : [],
    };
  });

  // ── Overview ──────────────────────────────────────────────────────────────
  const conferences = (subdivision: "fbs" | "fcs") => {
    const byConference = new Map<string, CfbTeamDoc[]>();
    for (const team of teams) {
      if (team.subdivision !== subdivision) continue;
      const members = byConference.get(team.conference);
      if (members) members.push(team);
      else byConference.set(team.conference, [team]);
    }
    return [...byConference]
      .sort(
        (a, b) => Number(independent(a[0])) - Number(independent(b[0])) || a[0].localeCompare(b[0]),
      )
      .map(([name, members]) => ({
        name,
        teams: [...members].sort(compareStandings).map(standingOf),
      }));
  };
  const boxGames = new Set<string>();
  for (const played of box.teamGames.values()) for (const id of played) boxGames.add(id);

  // ── Games ─────────────────────────────────────────────────────────────────
  const teamById = new Map(teams.map((team) => [team.teamId, team]));
  const playerById = new Map(players.map((player) => [player.playerId, player]));
  const teamLines = teamBoxLines(input.teamBox);
  const modeledGames: CfbGameDoc[] = [];
  const boxes: CfbGameBoxDoc[] = [];
  for (const { row, homeId, awayId, id } of ordered) {
    if (!included.has(homeId) && !included.has(awayId)) continue;
    const completed = row.completed === true;
    const side = (teamId: string, home: boolean) => {
      const team = teamById.get(teamId);
      const listed = espn.get(teamId);
      const prefix = home ? "home" : "away";
      return {
        teamId,
        name: nameOf(teamId),
        abbreviation: team?.abbreviation ?? toText(listed?.abbreviation),
        logo: team?.logo ?? espnImage(listed?.team_logo, "/i/teamlogos/ncaa/"),
        color: team?.color ?? toColor(listed?.color),
        subdivision: included.get(teamId) ?? null,
        conference: team?.conference ?? toText(row[`${prefix}_conference`]),
        rank: toNumber(row[`${prefix}_rank`]),
        points: completed ? toNumber(row[`${prefix}_points`]) : null,
        linked: included.has(teamId),
      };
    };
    const lineup = (teamId: string) => ({
      teamId,
      totals: teamLines.get(`${id}|${teamId}`) ?? null,
      players: [...(input.playerBox.lines.get(`${id}|${teamId}`) ?? new Map<string, GameLine>())]
        .map(([playerId, line]) => {
          const profile = playerById.get(playerId);
          return {
            playerId,
            name: profile?.name ?? line.name ?? `Player ${playerId}`,
            position: profile?.position ?? null,
            linked: profile !== undefined && profile.teamId === teamId,
            stats: line.stats,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name) || byId(a.playerId, b.playerId)),
    });
    const home = lineup(homeId);
    const away = lineup(awayId);
    // Either side's player lines or team totals make a box score: a game with
    // team-box data but no player rows still has one.
    const hasBox =
      home.players.length > 0 || away.players.length > 0 || !!home.totals || !!away.totals;
    modeledGames.push({
      gameId: id,
      week: toNumber(row.week),
      seasonType: toText(row.season_type) === "postseason" ? "postseason" : "regular",
      date: toDate(row.start_date),
      completed,
      neutral: row.neutral_site === true,
      conferenceGame: conferenceGames.has(id),
      venue: toText(row.venue),
      notes: toText(row.notes),
      home: side(homeId, true),
      away: side(awayId, false),
      boxScore: hasBox,
    });
    if (hasBox) boxes.push({ gameId: id, home, away });
  }
  return {
    season: input.season,
    teams,
    players,
    games: modeledGames,
    boxes,
    leaders,
    overview: {
      poll: input.poll,
      weeks: scoreboardWeeks(modeledGames),
      fbs: conferences("fbs"),
      fcs: conferences("fcs"),
      fbsGames: fbsGames.size,
      fbsBoxScoreGames: [...fbsGames].filter((id) => boxGames.has(id)).length,
    },
  };
}

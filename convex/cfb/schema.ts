import { defineTable } from "convex/server";
import { v, type Infer } from "convex/values";

// College football tables. Spread into the root schema; owned by convex/cfb/.
//
// A season is published as one generation: every document carries the
// generation it belongs to and readers resolve `cfbSeasons.active` first, so a
// refresh becomes visible only when the pointer flips.

const num = v.union(v.number(), v.null());
const text = v.union(v.string(), v.null());

export const subdivision = v.union(v.literal("fbs"), v.literal("fcs"));
export const record = v.object({
  wins: v.number(),
  losses: v.number(),
  ties: v.number(),
});

/** Missing statistics are null or an absent category. Never zero. */
export const playerStats = v.object({
  passing: v.optional(v.object({ cmp: num, att: num, yds: num, td: num, int: num })),
  rushing: v.optional(v.object({ att: num, yds: num, td: num, long: num })),
  receiving: v.optional(v.object({ rec: num, yds: num, td: num, long: num })),
  defense: v.optional(
    v.object({
      tackles: num,
      solo: num,
      sacks: num,
      tfl: num,
      pd: num,
      hurries: num,
      td: num,
    }),
  ),
  interceptions: v.optional(v.object({ int: num, yds: num, td: num })),
  fumbles: v.optional(v.object({ fum: num, lost: num, rec: num })),
  kicking: v.optional(v.object({ fgm: num, fga: num, long: num, xpm: num, xpa: num, pts: num })),
  punting: v.optional(v.object({ punts: num, yds: num, long: num, in20: num, tb: num })),
  kickReturns: v.optional(v.object({ ret: num, yds: num, td: num, long: num })),
  puntReturns: v.optional(v.object({ ret: num, yds: num, td: num, long: num })),
});

/** One percentile axis: the observed value and its rank among peers (0–100,
 * higher is better already applied). `percentile` is null when unqualified. */
export const spiderAxis = v.object({
  key: v.string(),
  value: num,
  percentile: num,
});

export const scheduleGame = v.object({
  gameId: v.string(),
  date: text,
  week: num,
  seasonType: v.union(v.literal("regular"), v.literal("postseason")),
  site: v.union(v.literal("home"), v.literal("away"), v.literal("neutral")),
  opponentId: v.string(),
  opponent: v.string(),
  /** True when the opponent has its own profile in this season. */
  opponentLinked: v.boolean(),
  rank: num,
  opponentRank: num,
  completed: v.boolean(),
  pointsFor: num,
  pointsAgainst: num,
  result: v.union(v.literal("W"), v.literal("L"), v.literal("T"), v.null()),
  conferenceGame: v.boolean(),
  notes: text,
});

/** Team totals over the games that have an ESPN box score (`games`). */
export const teamTotals = v.object({
  games: v.number(),
  totalYards: num,
  passYards: num,
  rushYards: num,
  firstDowns: num,
  turnovers: num,
  penalties: num,
  penaltyYards: num,
  thirdDownConversions: num,
  thirdDownAttempts: num,
  yardsAllowed: num,
  passYardsAllowed: num,
  rushYardsAllowed: num,
  takeaways: num,
});

export const leaderRow = v.object({
  playerId: v.string(),
  name: v.string(),
  teamId: v.string(),
  team: v.string(),
  position: text,
  games: v.number(),
  value: v.number(),
});
const format = v.union(v.literal("int"), v.literal("dec1"), v.literal("dec2"), v.literal("pct1"));
export const leaderCategory = v.object({
  key: v.string(),
  label: v.string(),
  format,
  minimum: text,
  rows: v.array(leaderRow),
});

export const teamFields = {
  teamId: v.string(),
  name: v.string(),
  mascot: text,
  abbreviation: text,
  logo: text,
  color: text,
  alternateColor: text,
  subdivision,
  conference: v.string(),
  venue: text,
  location: text,
  /** Latest AP rank for the season, when ranked. */
  rank: num,
  overall: record,
  conferenceRecord: record,
  home: record,
  away: record,
  neutral: record,
  pointsFor: v.number(),
  pointsAgainst: v.number(),
  /** Completed games with a known score, and how many have an ESPN box score. */
  games: v.number(),
  boxScoreGames: v.number(),
  schedule: v.array(scheduleGame),
  totals: v.union(teamTotals, v.null()),
  leaders: v.array(leaderCategory),
};
export const team = v.object(teamFields);
export type CfbTeamDoc = Infer<typeof team>;

export const playerFields = {
  playerId: v.string(),
  name: v.string(),
  teamId: v.string(),
  team: v.string(),
  position: text,
  positionName: text,
  /** Peer group for percentiles; `groupInferred` when derived from production. */
  group: text,
  groupInferred: v.boolean(),
  jersey: text,
  height: num,
  weight: num,
  classYear: text,
  hometown: text,
  headshot: text,
  /** Games with at least one box-score line. Zero for roster-only players. */
  games: v.number(),
  teamGames: v.number(),
  stats: playerStats,
  spider: v.array(spiderAxis),
  /** Number of same-group players with any box-score production. */
  peers: v.number(),
  /** Comparable season production for browse ordering (model 2 onward). */
  production: v.optional(v.number()),
};
export const player = v.object(playerFields);
export type CfbPlayerDoc = Infer<typeof player>;

export const pollEntry = v.object({
  rank: v.number(),
  teamId: text,
  name: v.string(),
  record: text,
  points: num,
  firstPlaceVotes: num,
  previousRank: num,
});
/** One team of the playoff field, as the selection committee seeded it. */
export const playoffSeed = v.object({ seed: v.number(), teamId: text, name: v.string() });
export const poll = v.object({
  name: v.string(),
  /** "Final Rankings", "Week 13", … as published by ESPN. */
  label: v.string(),
  final: v.boolean(),
  ranks: v.array(pollEntry),
  /** The College Football Playoff seedings, published beside the poll once the
   * field is chosen. Absent before that and in generations modeled without it. */
  seeds: v.optional(v.array(playoffSeed)),
});

export const standingsTeam = v.object({
  teamId: v.string(),
  name: v.string(),
  abbreviation: text,
  logo: text,
  color: text,
  rank: num,
  overall: record,
  conferenceRecord: record,
  pointsFor: v.number(),
  pointsAgainst: v.number(),
});
export const conference = v.object({
  name: v.string(),
  teams: v.array(standingsTeam),
});
/** One scoreboard week: every game involving a Division I team. */
export const week = v.object({
  seasonType: v.union(v.literal("regular"), v.literal("postseason")),
  week: v.number(),
  games: v.number(),
  completed: v.number(),
  start: text,
  end: text,
});
export const overviewFields = {
  poll: v.union(poll, v.null()),
  /** Optional for generations published before per-game data (model 1). */
  weeks: v.optional(v.array(week)),
  fbs: v.array(conference),
  fcs: v.array(conference),
  /** Completed FBS games, and how many of them have an ESPN box score. */
  fbsGames: v.number(),
  fbsBoxScoreGames: v.number(),
};
export const overview = v.object(overviewFields);
export type CfbOverviewDoc = Infer<typeof overview>;

// ── Games ─────────────────────────────────────────────────────────────────

export const gameSide = v.object({
  teamId: v.string(),
  name: v.string(),
  abbreviation: text,
  logo: text,
  color: text,
  /** Null for a non-Division I opponent, which has no profile. */
  subdivision: v.union(subdivision, v.null()),
  conference: text,
  rank: num,
  points: num,
  /** True when this team has its own profile in this season. */
  linked: v.boolean(),
});
export const gameFields = {
  gameId: v.string(),
  week: num,
  seasonType: v.union(v.literal("regular"), v.literal("postseason")),
  date: text,
  completed: v.boolean(),
  neutral: v.boolean(),
  conferenceGame: v.boolean(),
  venue: text,
  notes: text,
  home: gameSide,
  away: gameSide,
  /** True when ESPN published a box score (a cfbGameBoxes document exists). */
  boxScore: v.boolean(),
};
export const game = v.object(gameFields);
export type CfbGameDoc = Infer<typeof game>;

/** One team's line in one game's ESPN team box score. */
export const teamBoxLine = v.object({
  totalYards: num,
  passYards: num,
  rushYards: num,
  firstDowns: num,
  turnovers: num,
  fumblesLost: num,
  interceptions: num,
  penalties: num,
  penaltyYards: num,
  completions: num,
  passAttempts: num,
  rushAttempts: num,
  thirdDownConversions: num,
  thirdDownAttempts: num,
  fourthDownConversions: num,
  fourthDownAttempts: num,
  /** "mm:ss" as published. */
  possession: text,
});
export const boxPlayer = v.object({
  playerId: v.string(),
  name: v.string(),
  position: text,
  /** True when the player has a profile this season. */
  linked: v.boolean(),
  stats: playerStats,
});
export const boxSide = v.object({
  teamId: v.string(),
  totals: v.union(teamBoxLine, v.null()),
  players: v.array(boxPlayer),
});
export const gameBoxFields = {
  gameId: v.string(),
  home: boxSide,
  away: boxSide,
};
export const gameBox = v.object(gameBoxFields);
export type CfbGameBoxDoc = Infer<typeof gameBox>;
/** How a box score rests: both sides as deflated JSON (see ../pack). A box is
 * only ever read whole, by game, and is by far the largest college document. */
export type CfbBoxSides = Pick<CfbGameBoxDoc, "home" | "away">;

export const counts = v.object({
  teams: v.number(),
  players: v.number(),
  /** Optional for generations written before per-game data (model 1). */
  games: v.optional(v.number()),
  boxes: v.optional(v.number()),
});

const generation = v.id("cfbGenerations");

/** What the active generation was built from, so a later check can ask whether
 * upstream changed before downloading it: the validator of every release asset,
 * a digest of the poll (which has no validator), and the model that read them. */
export const seasonSource = v.object({
  generation,
  model: v.number(),
  assets: v.array(v.object({ url: v.string(), etag: v.string() })),
  poll: v.string(),
});

/** One scoreboard day (`YYYYMMDD`, US Eastern) and a digest of the final scores
 * it listed, so a scores check can tell a new result from one already stored. */
export const scoreDay = v.object({ day: v.string(), digest: v.string() });
/** One finished game as the scoreboard reports it (see ./scoreboard). */
export const finalScore = v.object({
  gameId: v.string(),
  homeId: v.string(),
  awayId: v.string(),
  homePoints: v.number(),
  awayPoints: v.number(),
});

export const cfbTables = {
  cfbSeasons: defineTable({
    season: v.number(),
    active: v.union(generation, v.null()),
    /** Last time upstream was confirmed to match the active generation. */
    checkedAt: v.number(),
    /** Absent until a refresh has recorded it; the check then downloads. */
    source: v.optional(seasonSource),
    /** Absent until a refresh or a scores check of the season in progress has
     * read the scoreboard. */
    scores: v.optional(v.array(scoreDay)),
  }).index("by_season", ["season"]),
  cfbGenerations: defineTable({
    season: v.number(),
    state: v.union(
      v.literal("writing"),
      v.literal("active"),
      v.literal("retired"),
      v.literal("failed"),
    ),
    /** SHA-256 of the modeled season. Equal fingerprints make a refresh a no-op.
     * Results written in place (see ./results) mark it, because the generation
     * is then no longer the season it names: the next refresh replaces it. */
    fingerprint: v.string(),
    startedAt: v.number(),
    finishedAt: v.union(v.number(), v.null()),
    expected: counts,
    written: counts,
    bytes: v.number(),
  }).index("by_season_and_state", ["season", "state"]),
  // The season-level documents rest as deflated JSON (see ../pack): each is
  // read whole by every page that shows standings, the poll or leaders. The
  // packed values are a CfbOverviewDoc and a leaderCategory[] (see ./stored).
  cfbOverviews: defineTable({
    generation,
    season: v.number(),
    packed: v.bytes(),
  }).index("by_generation", ["generation"]),
  cfbLeaders: defineTable({
    generation,
    season: v.number(),
    packed: v.bytes(),
  }).index("by_generation", ["generation"]),
  cfbTeams: defineTable({ generation, season: v.number(), ...teamFields })
    .index("by_generation_and_team", ["generation", "teamId"])
    .searchIndex("search_name", {
      searchField: "name",
      filterFields: ["generation"],
    }),
  cfbPlayers: defineTable({ generation, season: v.number(), ...playerFields })
    .index("by_generation_and_player", ["generation", "playerId"])
    .index("by_generation_and_team", ["generation", "teamId"])
    .index("by_generation_and_production", ["generation", "production"])
    .index("by_generation_group_and_production", ["generation", "group", "production"])
    .searchIndex("search_name", {
      searchField: "name",
      filterFields: ["generation"],
    }),
  cfbGames: defineTable({ generation, season: v.number(), ...gameFields })
    .index("by_generation_and_week", ["generation", "seasonType", "week"])
    .index("by_game", ["gameId"]),
  cfbGameBoxes: defineTable({
    generation,
    season: v.number(),
    gameId: v.string(),
    packed: v.bytes(),
  }).index("by_generation_and_game", ["generation", "gameId"]),
  /** One On3 recruiting snapshot per class year, replaced on refresh. */
  cfbRecruiting: defineTable({
    year: v.number(),
    retrievedAt: v.number(),
    /** The class's teams and prospects (see ./stored). */
    packed: v.bytes(),
  }).index("by_year", ["year"]),
};

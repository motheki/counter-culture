/** College football statistic definitions shared by Convex modeling and the UI.
 * Pure and dependency-free: no I/O, no Convex, no React.
 *
 * A missing statistic is `null` (or an absent category) and is never coerced to
 * zero: ESPN box scores only list a player in a category they recorded. */

type N = number | null;

export type CfbStats = {
  passing?: { cmp: N; att: N; yds: N; td: N; int: N };
  rushing?: { att: N; yds: N; td: N; long: N };
  receiving?: { rec: N; yds: N; td: N; long: N };
  defense?: { tackles: N; solo: N; sacks: N; tfl: N; pd: N; hurries: N; td: N };
  interceptions?: { int: N; yds: N; td: N };
  fumbles?: { fum: N; lost: N; rec: N };
  kicking?: { fgm: N; fga: N; long: N; xpm: N; xpa: N; pts: N };
  punting?: { punts: N; yds: N; long: N; in20: N; tb: N };
  kickReturns?: { ret: N; yds: N; td: N; long: N };
  puntReturns?: { ret: N; yds: N; td: N; long: N };
};
export type CfbCategory = keyof CfbStats;

export type CfbFormat = "int" | "dec1" | "dec2" | "pct1";

const formatters: Record<CfbFormat, Intl.NumberFormat> = {
  int: new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }),
  dec1: new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }),
  dec2: new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }),
  pct1: new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }),
};

/** A dash means unavailable, never zero. */
export function formatCfb(value: number | null | undefined, format: CfbFormat = "int"): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const text = formatters[format].format(value);
  return format === "pct1" ? `${text}%` : text;
}

/** Null-safe quotient: unknown operands or an empty denominator stay unknown. */
export function ratio(numerator: N | undefined, denominator: N | undefined, scale = 1): N {
  if (typeof numerator !== "number" || typeof denominator !== "number" || denominator <= 0)
    return null;
  return (numerator / denominator) * scale;
}

/** NCAA passing efficiency. */
export function passerRating(passing: CfbStats["passing"]): N {
  if (!passing) return null;
  const { cmp, att, yds, td, int } = passing;
  if (cmp === null || att === null || yds === null || td === null || int === null || att <= 0)
    return null;
  return (8.4 * yds + 330 * td + 100 * cmp - 200 * int) / att;
}

function sum(...values: (N | undefined)[]): N {
  let total = 0;
  let seen = false;
  for (const value of values) {
    if (typeof value !== "number") continue;
    total += value;
    seen = true;
  }
  return seen ? total : null;
}

export type CfbStatColumn = {
  key: string;
  label: string;
  title: string;
  format: CfbFormat;
  value: (stats: CfbStats) => N;
};
export type CfbStatTable = {
  key: CfbCategory;
  label: string;
  columns: CfbStatColumn[];
};

/** Column order for the season and career tables. */
export const CFB_STAT_TABLES: CfbStatTable[] = [
  {
    key: "passing",
    label: "Passing",
    columns: [
      {
        key: "cmp",
        label: "CMP",
        title: "Completions",
        format: "int",
        value: (s) => s.passing?.cmp ?? null,
      },
      {
        key: "att",
        label: "ATT",
        title: "Attempts",
        format: "int",
        value: (s) => s.passing?.att ?? null,
      },
      {
        key: "pct",
        label: "CMP%",
        title: "Completion percentage",
        format: "pct1",
        value: (s) => ratio(s.passing?.cmp, s.passing?.att, 100),
      },
      {
        key: "yds",
        label: "YDS",
        title: "Passing yards",
        format: "int",
        value: (s) => s.passing?.yds ?? null,
      },
      {
        key: "ypa",
        label: "Y/A",
        title: "Yards per attempt",
        format: "dec1",
        value: (s) => ratio(s.passing?.yds, s.passing?.att),
      },
      {
        key: "td",
        label: "TD",
        title: "Passing touchdowns",
        format: "int",
        value: (s) => s.passing?.td ?? null,
      },
      {
        key: "int",
        label: "INT",
        title: "Interceptions thrown",
        format: "int",
        value: (s) => s.passing?.int ?? null,
      },
      {
        key: "rtg",
        label: "RTG",
        title: "NCAA passer rating",
        format: "dec1",
        value: (s) => passerRating(s.passing),
      },
    ],
  },
  {
    key: "rushing",
    label: "Rushing",
    columns: [
      {
        key: "att",
        label: "CAR",
        title: "Carries",
        format: "int",
        value: (s) => s.rushing?.att ?? null,
      },
      {
        key: "yds",
        label: "YDS",
        title: "Rushing yards",
        format: "int",
        value: (s) => s.rushing?.yds ?? null,
      },
      {
        key: "ypc",
        label: "Y/C",
        title: "Yards per carry",
        format: "dec1",
        value: (s) => ratio(s.rushing?.yds, s.rushing?.att),
      },
      {
        key: "td",
        label: "TD",
        title: "Rushing touchdowns",
        format: "int",
        value: (s) => s.rushing?.td ?? null,
      },
      {
        key: "long",
        label: "LNG",
        title: "Longest rush",
        format: "int",
        value: (s) => s.rushing?.long ?? null,
      },
    ],
  },
  {
    key: "receiving",
    label: "Receiving",
    columns: [
      {
        key: "rec",
        label: "REC",
        title: "Receptions",
        format: "int",
        value: (s) => s.receiving?.rec ?? null,
      },
      {
        key: "yds",
        label: "YDS",
        title: "Receiving yards",
        format: "int",
        value: (s) => s.receiving?.yds ?? null,
      },
      {
        key: "ypr",
        label: "Y/R",
        title: "Yards per reception",
        format: "dec1",
        value: (s) => ratio(s.receiving?.yds, s.receiving?.rec),
      },
      {
        key: "td",
        label: "TD",
        title: "Receiving touchdowns",
        format: "int",
        value: (s) => s.receiving?.td ?? null,
      },
      {
        key: "long",
        label: "LNG",
        title: "Longest reception",
        format: "int",
        value: (s) => s.receiving?.long ?? null,
      },
    ],
  },
  {
    key: "defense",
    label: "Defense",
    columns: [
      {
        key: "tackles",
        label: "TKL",
        title: "Total tackles",
        format: "int",
        value: (s) => s.defense?.tackles ?? null,
      },
      {
        key: "solo",
        label: "SOLO",
        title: "Solo tackles",
        format: "int",
        value: (s) => s.defense?.solo ?? null,
      },
      {
        key: "tfl",
        label: "TFL",
        title: "Tackles for loss",
        format: "int",
        value: (s) => s.defense?.tfl ?? null,
      },
      {
        key: "sacks",
        label: "SACK",
        title: "Sacks",
        format: "int",
        value: (s) => s.defense?.sacks ?? null,
      },
      {
        key: "pd",
        label: "PD",
        title: "Passes defended",
        format: "int",
        value: (s) => s.defense?.pd ?? null,
      },
      {
        key: "hurries",
        label: "QBH",
        title: "Quarterback hurries",
        format: "int",
        value: (s) => s.defense?.hurries ?? null,
      },
      {
        key: "td",
        label: "TD",
        title: "Defensive touchdowns",
        format: "int",
        value: (s) => s.defense?.td ?? null,
      },
    ],
  },
  {
    key: "interceptions",
    label: "Interceptions",
    columns: [
      {
        key: "int",
        label: "INT",
        title: "Interceptions",
        format: "int",
        value: (s) => s.interceptions?.int ?? null,
      },
      {
        key: "yds",
        label: "YDS",
        title: "Interception return yards",
        format: "int",
        value: (s) => s.interceptions?.yds ?? null,
      },
      {
        key: "td",
        label: "TD",
        title: "Interception return touchdowns",
        format: "int",
        value: (s) => s.interceptions?.td ?? null,
      },
    ],
  },
  {
    key: "fumbles",
    label: "Fumbles",
    columns: [
      {
        key: "fum",
        label: "FUM",
        title: "Fumbles",
        format: "int",
        value: (s) => s.fumbles?.fum ?? null,
      },
      {
        key: "lost",
        label: "LOST",
        title: "Fumbles lost",
        format: "int",
        value: (s) => s.fumbles?.lost ?? null,
      },
      {
        key: "rec",
        label: "REC",
        title: "Fumbles recovered",
        format: "int",
        value: (s) => s.fumbles?.rec ?? null,
      },
    ],
  },
  {
    key: "kicking",
    label: "Kicking",
    columns: [
      {
        key: "fgm",
        label: "FGM",
        title: "Field goals made",
        format: "int",
        value: (s) => s.kicking?.fgm ?? null,
      },
      {
        key: "fga",
        label: "FGA",
        title: "Field goals attempted",
        format: "int",
        value: (s) => s.kicking?.fga ?? null,
      },
      {
        key: "pct",
        label: "FG%",
        title: "Field goal percentage",
        format: "pct1",
        value: (s) => ratio(s.kicking?.fgm, s.kicking?.fga, 100),
      },
      {
        key: "long",
        label: "LNG",
        title: "Longest field goal",
        format: "int",
        value: (s) => s.kicking?.long ?? null,
      },
      {
        key: "xpm",
        label: "XPM",
        title: "Extra points made",
        format: "int",
        value: (s) => s.kicking?.xpm ?? null,
      },
      {
        key: "xpa",
        label: "XPA",
        title: "Extra points attempted",
        format: "int",
        value: (s) => s.kicking?.xpa ?? null,
      },
      {
        key: "pts",
        label: "PTS",
        title: "Kicking points",
        format: "int",
        value: (s) => s.kicking?.pts ?? null,
      },
    ],
  },
  {
    key: "punting",
    label: "Punting",
    columns: [
      {
        key: "punts",
        label: "PUNTS",
        title: "Punts",
        format: "int",
        value: (s) => s.punting?.punts ?? null,
      },
      {
        key: "yds",
        label: "YDS",
        title: "Punt yards",
        format: "int",
        value: (s) => s.punting?.yds ?? null,
      },
      {
        key: "avg",
        label: "AVG",
        title: "Yards per punt",
        format: "dec1",
        value: (s) => ratio(s.punting?.yds, s.punting?.punts),
      },
      {
        key: "long",
        label: "LNG",
        title: "Longest punt",
        format: "int",
        value: (s) => s.punting?.long ?? null,
      },
      {
        key: "in20",
        label: "IN20",
        title: "Punts inside the 20",
        format: "int",
        value: (s) => s.punting?.in20 ?? null,
      },
      {
        key: "tb",
        label: "TB",
        title: "Touchbacks",
        format: "int",
        value: (s) => s.punting?.tb ?? null,
      },
    ],
  },
  {
    key: "kickReturns",
    label: "Kick returns",
    columns: [
      {
        key: "ret",
        label: "RET",
        title: "Kick returns",
        format: "int",
        value: (s) => s.kickReturns?.ret ?? null,
      },
      {
        key: "yds",
        label: "YDS",
        title: "Kick return yards",
        format: "int",
        value: (s) => s.kickReturns?.yds ?? null,
      },
      {
        key: "avg",
        label: "AVG",
        title: "Yards per kick return",
        format: "dec1",
        value: (s) => ratio(s.kickReturns?.yds, s.kickReturns?.ret),
      },
      {
        key: "td",
        label: "TD",
        title: "Kick return touchdowns",
        format: "int",
        value: (s) => s.kickReturns?.td ?? null,
      },
      {
        key: "long",
        label: "LNG",
        title: "Longest kick return",
        format: "int",
        value: (s) => s.kickReturns?.long ?? null,
      },
    ],
  },
  {
    key: "puntReturns",
    label: "Punt returns",
    columns: [
      {
        key: "ret",
        label: "RET",
        title: "Punt returns",
        format: "int",
        value: (s) => s.puntReturns?.ret ?? null,
      },
      {
        key: "yds",
        label: "YDS",
        title: "Punt return yards",
        format: "int",
        value: (s) => s.puntReturns?.yds ?? null,
      },
      {
        key: "avg",
        label: "AVG",
        title: "Yards per punt return",
        format: "dec1",
        value: (s) => ratio(s.puntReturns?.yds, s.puntReturns?.ret),
      },
      {
        key: "td",
        label: "TD",
        title: "Punt return touchdowns",
        format: "int",
        value: (s) => s.puntReturns?.td ?? null,
      },
      {
        key: "long",
        label: "LNG",
        title: "Longest punt return",
        format: "int",
        value: (s) => s.puntReturns?.long ?? null,
      },
    ],
  },
];

// ── Position groups ─────────────────────────────────────────────────────────

/** `REC` and `DEF` exist only for seasons whose rosters carry no position. */
export const CFB_GROUPS = [
  "QB",
  "RB",
  "WR",
  "TE",
  "REC",
  "OL",
  "DL",
  "LB",
  "DB",
  "DEF",
  "K",
  "P",
  "LS",
] as const;
export type CfbGroup = (typeof CFB_GROUPS)[number];

export function isCfbGroup(value: unknown): value is CfbGroup {
  return CFB_GROUPS.some((group) => group === value);
}

export const CFB_GROUP_LABELS: Record<CfbGroup, { singular: string; plural: string }> = {
  QB: { singular: "Quarterback", plural: "quarterbacks" },
  RB: { singular: "Running back", plural: "running backs" },
  WR: { singular: "Wide receiver", plural: "wide receivers" },
  TE: { singular: "Tight end", plural: "tight ends" },
  REC: { singular: "Pass catcher", plural: "pass catchers" },
  OL: { singular: "Offensive line", plural: "offensive linemen" },
  DL: { singular: "Defensive line", plural: "defensive linemen" },
  LB: { singular: "Linebacker", plural: "linebackers" },
  DB: { singular: "Defensive back", plural: "defensive backs" },
  DEF: { singular: "Defender", plural: "defenders" },
  K: { singular: "Kicker", plural: "kickers" },
  P: { singular: "Punter", plural: "punters" },
  LS: { singular: "Long snapper", plural: "long snappers" },
};

const POSITION_GROUPS: Record<string, CfbGroup> = {
  QB: "QB",
  RB: "RB",
  FB: "RB",
  HB: "RB",
  TB: "RB",
  WR: "WR",
  TE: "TE",
  OL: "OL",
  OT: "OL",
  OG: "OL",
  G: "OL",
  C: "OL",
  T: "OL",
  DL: "DL",
  DE: "DL",
  DT: "DL",
  NT: "DL",
  EDGE: "DL",
  LB: "LB",
  ILB: "LB",
  OLB: "LB",
  MLB: "LB",
  DB: "DB",
  CB: "DB",
  S: "DB",
  FS: "DB",
  SS: "DB",
  PK: "K",
  K: "K",
  P: "P",
  LS: "LS",
};

/** Roster position → peer group; unknown or generic positions return null. */
export function positionGroup(position: string | null | undefined): CfbGroup | null {
  return POSITION_GROUPS[(position ?? "").trim().toUpperCase()] ?? null;
}

/** Older rosters carry no position. Infer a peer group from recorded production
 * only when it is unambiguous; otherwise the player stays ungrouped. */
export function inferGroup(stats: CfbStats): CfbGroup | null {
  const passes = stats.passing?.att ?? 0;
  const carries = stats.rushing?.att ?? 0;
  const catches = stats.receiving?.rec ?? 0;
  const tackles = stats.defense?.tackles ?? 0;
  const kicks = (stats.kicking?.fga ?? 0) + (stats.kicking?.xpa ?? 0);
  const punts = stats.punting?.punts ?? 0;
  const offense = passes + carries + catches;
  if (punts > 0 && punts >= kicks && punts > offense) return "P";
  if (kicks > 0 && kicks > offense) return "K";
  if (passes >= 10 && passes >= carries) return "QB";
  if (tackles > offense || (offense === 0 && (stats.interceptions?.int ?? 0) > 0)) return "DEF";
  if (carries > 0 && carries >= catches) return "RB";
  if (catches > 0) return "REC";
  return null;
}

// ── Percentile axes ─────────────────────────────────────────────────────────

/** What a rate or volume is measured against. `teamGames` is the number of the
 * player's team games that have a box score, so thresholds scale mid-season. */
export type CfbMetricInput = {
  stats: CfbStats;
  games: number;
  teamGames: number;
};

export type CfbAxisDefinition = {
  key: string;
  label: string;
  short: string;
  /** What the value counts, written after it: "yds/g", "TD". Percentages carry
   * their own sign and the passer rating is a bare index, so those have none. */
  unit?: string;
  format: CfbFormat;
  higherIsBetter: boolean;
  value: (input: CfbMetricInput) => N;
  /** Sample-size gate for rate statistics. Unqualified players are unranked. */
  qualifies?: (input: CfbMetricInput) => boolean;
  minimum?: string;
};

const perGame = (value: N | undefined, input: CfbMetricInput) => ratio(value, input.games);
const passQualified = (i: CfbMetricInput) => (i.stats.passing?.att ?? 0) >= 5 * i.teamGames;
const rushQualified = (i: CfbMetricInput) => (i.stats.rushing?.att ?? 0) >= 3 * i.teamGames;
const catchQualified = (i: CfbMetricInput) => (i.stats.receiving?.rec ?? 0) >= i.teamGames;
const PASS_MIN = "Minimum 5 pass attempts per team game";
const RUSH_MIN = "Minimum 3 carries per team game";
const CATCH_MIN = "Minimum 1 reception per team game";

const AXES = {
  passYdsG: {
    key: "passYdsG",
    label: "Passing yards per game",
    short: "Pass Y/G",
    unit: "yds/g",
    format: "dec1",
    higherIsBetter: true,
    value: (i) => perGame(i.stats.passing?.yds, i),
  },
  cmpPct: {
    key: "cmpPct",
    label: "Completion percentage",
    short: "CMP%",
    format: "pct1",
    higherIsBetter: true,
    value: (i) => ratio(i.stats.passing?.cmp, i.stats.passing?.att, 100),
    qualifies: passQualified,
    minimum: PASS_MIN,
  },
  ypa: {
    key: "ypa",
    label: "Yards per attempt",
    short: "Y/A",
    unit: "yds/att",
    format: "dec1",
    higherIsBetter: true,
    value: (i) => ratio(i.stats.passing?.yds, i.stats.passing?.att),
    qualifies: passQualified,
    minimum: PASS_MIN,
  },
  tdPct: {
    key: "tdPct",
    label: "Touchdown rate",
    short: "TD%",
    format: "pct1",
    higherIsBetter: true,
    value: (i) => ratio(i.stats.passing?.td, i.stats.passing?.att, 100),
    qualifies: passQualified,
    minimum: PASS_MIN,
  },
  intPct: {
    key: "intPct",
    label: "Interception rate",
    short: "INT%",
    format: "pct1",
    higherIsBetter: false,
    value: (i) => ratio(i.stats.passing?.int, i.stats.passing?.att, 100),
    qualifies: passQualified,
    minimum: PASS_MIN,
  },
  rating: {
    key: "rating",
    label: "Passer rating",
    short: "RTG",
    format: "dec1",
    higherIsBetter: true,
    value: (i) => passerRating(i.stats.passing),
    qualifies: passQualified,
    minimum: PASS_MIN,
  },
  rushYdsG: {
    key: "rushYdsG",
    label: "Rushing yards per game",
    short: "Rush Y/G",
    unit: "yds/g",
    format: "dec1",
    higherIsBetter: true,
    value: (i) => perGame(i.stats.rushing?.yds, i),
  },
  ypc: {
    key: "ypc",
    label: "Yards per carry",
    short: "Y/C",
    unit: "yds/car",
    format: "dec1",
    higherIsBetter: true,
    value: (i) => ratio(i.stats.rushing?.yds, i.stats.rushing?.att),
    qualifies: rushQualified,
    minimum: RUSH_MIN,
  },
  rushTd: {
    key: "rushTd",
    label: "Rushing touchdowns",
    short: "Rush TD",
    unit: "TD",
    format: "int",
    higherIsBetter: true,
    value: (i) => i.stats.rushing?.td ?? null,
  },
  recG: {
    key: "recG",
    label: "Receptions per game",
    short: "REC/G",
    unit: "rec/g",
    format: "dec1",
    higherIsBetter: true,
    value: (i) => perGame(i.stats.receiving?.rec, i),
  },
  recYdsG: {
    key: "recYdsG",
    label: "Receiving yards per game",
    short: "Rec Y/G",
    unit: "yds/g",
    format: "dec1",
    higherIsBetter: true,
    value: (i) => perGame(i.stats.receiving?.yds, i),
  },
  ypr: {
    key: "ypr",
    label: "Yards per reception",
    short: "Y/R",
    unit: "yds/rec",
    format: "dec1",
    higherIsBetter: true,
    value: (i) => ratio(i.stats.receiving?.yds, i.stats.receiving?.rec),
    qualifies: catchQualified,
    minimum: CATCH_MIN,
  },
  recTd: {
    key: "recTd",
    label: "Receiving touchdowns",
    short: "Rec TD",
    unit: "TD",
    format: "int",
    higherIsBetter: true,
    value: (i) => i.stats.receiving?.td ?? null,
  },
  longRec: {
    key: "longRec",
    label: "Longest reception",
    short: "Long",
    unit: "yds",
    format: "int",
    higherIsBetter: true,
    value: (i) => i.stats.receiving?.long ?? null,
  },
  scrimmageTd: {
    key: "scrimmageTd",
    label: "Rushing and receiving touchdowns",
    short: "TD",
    unit: "TD",
    format: "int",
    higherIsBetter: true,
    value: (i) => sum(i.stats.rushing?.td, i.stats.receiving?.td),
  },
  tacklesG: {
    key: "tacklesG",
    label: "Tackles per game",
    short: "TKL/G",
    unit: "tkl/g",
    format: "dec1",
    higherIsBetter: true,
    value: (i) => perGame(i.stats.defense?.tackles, i),
  },
  soloG: {
    key: "soloG",
    label: "Solo tackles per game",
    short: "Solo/G",
    unit: "tkl/g",
    format: "dec1",
    higherIsBetter: true,
    value: (i) => perGame(i.stats.defense?.solo, i),
  },
  tfl: {
    key: "tfl",
    label: "Tackles for loss",
    short: "TFL",
    unit: "TFL",
    format: "int",
    higherIsBetter: true,
    value: (i) => i.stats.defense?.tfl ?? null,
  },
  sacks: {
    key: "sacks",
    label: "Sacks",
    short: "Sacks",
    unit: "sacks",
    format: "int",
    higherIsBetter: true,
    value: (i) => i.stats.defense?.sacks ?? null,
  },
  pd: {
    key: "pd",
    label: "Passes defended",
    short: "PD",
    unit: "PD",
    format: "int",
    higherIsBetter: true,
    value: (i) => i.stats.defense?.pd ?? null,
  },
  hurries: {
    key: "hurries",
    label: "Quarterback hurries",
    short: "QBH",
    unit: "hurries",
    format: "int",
    higherIsBetter: true,
    value: (i) => i.stats.defense?.hurries ?? null,
  },
  defInt: {
    key: "defInt",
    label: "Interceptions",
    short: "INT",
    unit: "INT",
    format: "int",
    higherIsBetter: true,
    value: (i) => i.stats.interceptions?.int ?? null,
  },
  fgPct: {
    key: "fgPct",
    label: "Field goal percentage",
    short: "FG%",
    format: "pct1",
    higherIsBetter: true,
    value: (i) => ratio(i.stats.kicking?.fgm, i.stats.kicking?.fga, 100),
    qualifies: (i) => (i.stats.kicking?.fga ?? 0) >= Math.max(3, 0.5 * i.teamGames),
    minimum: "Minimum 0.5 field goal attempts per team game",
  },
  fgm: {
    key: "fgm",
    label: "Field goals made",
    short: "FGM",
    unit: "FG",
    format: "int",
    higherIsBetter: true,
    value: (i) => i.stats.kicking?.fgm ?? null,
  },
  longFg: {
    key: "longFg",
    label: "Longest field goal",
    short: "Long",
    unit: "yds",
    format: "int",
    higherIsBetter: true,
    value: (i) => (i.stats.kicking?.fgm ? i.stats.kicking.long : null),
  },
  xpPct: {
    key: "xpPct",
    label: "Extra point percentage",
    short: "XP%",
    format: "pct1",
    higherIsBetter: true,
    value: (i) => ratio(i.stats.kicking?.xpm, i.stats.kicking?.xpa, 100),
    qualifies: (i) => (i.stats.kicking?.xpa ?? 0) >= Math.max(3, i.teamGames),
    minimum: "Minimum 1 extra point attempt per team game",
  },
  kickPtsG: {
    key: "kickPtsG",
    label: "Kicking points per game",
    short: "PTS/G",
    unit: "pts/g",
    format: "dec1",
    higherIsBetter: true,
    value: (i) => perGame(i.stats.kicking?.pts, i),
  },
  puntAvg: {
    key: "puntAvg",
    label: "Yards per punt",
    short: "AVG",
    unit: "yds/punt",
    format: "dec1",
    higherIsBetter: true,
    value: (i) => ratio(i.stats.punting?.yds, i.stats.punting?.punts),
    qualifies: (i) => (i.stats.punting?.punts ?? 0) >= Math.max(5, 2 * i.teamGames),
    minimum: "Minimum 2 punts per team game",
  },
  longPunt: {
    key: "longPunt",
    label: "Longest punt",
    short: "Long",
    unit: "yds",
    format: "int",
    higherIsBetter: true,
    value: (i) => i.stats.punting?.long ?? null,
  },
  in20Pct: {
    key: "in20Pct",
    label: "Punts inside the 20",
    short: "IN20%",
    format: "pct1",
    higherIsBetter: true,
    value: (i) => ratio(i.stats.punting?.in20, i.stats.punting?.punts, 100),
    qualifies: (i) => (i.stats.punting?.punts ?? 0) >= Math.max(5, 2 * i.teamGames),
    minimum: "Minimum 2 punts per team game",
  },
  tbPct: {
    key: "tbPct",
    label: "Touchback rate",
    short: "TB%",
    format: "pct1",
    higherIsBetter: false,
    value: (i) => ratio(i.stats.punting?.tb, i.stats.punting?.punts, 100),
    qualifies: (i) => (i.stats.punting?.punts ?? 0) >= Math.max(5, 2 * i.teamGames),
    minimum: "Minimum 2 punts per team game",
  },
  puntsG: {
    key: "puntsG",
    label: "Punts per game",
    short: "P/G",
    unit: "punts/g",
    format: "dec1",
    higherIsBetter: true,
    value: (i) => perGame(i.stats.punting?.punts, i),
  },
} satisfies Record<string, CfbAxisDefinition>;

export type CfbAxisKey = keyof typeof AXES;
export const CFB_AXES: Record<CfbAxisKey, CfbAxisDefinition> = AXES;
export function isCfbAxisKey(key: string): key is CfbAxisKey {
  return Object.hasOwn(CFB_AXES, key);
}

const A = AXES;
const receiverAxes = [A.recG, A.recYdsG, A.ypr, A.recTd, A.longRec];
/** Spider axes per peer group. Linemen and long snappers have no box-score
 * production, so they carry no profile. */
export const CFB_GROUP_AXES: Record<CfbGroup, CfbAxisDefinition[]> = {
  QB: [A.passYdsG, A.cmpPct, A.ypa, A.tdPct, A.intPct, A.rating, A.rushYdsG],
  RB: [A.rushYdsG, A.ypc, A.rushTd, A.recG, A.recYdsG, A.scrimmageTd],
  WR: receiverAxes,
  TE: receiverAxes,
  REC: receiverAxes,
  OL: [],
  DL: [A.tacklesG, A.soloG, A.tfl, A.sacks, A.hurries, A.pd],
  LB: [A.tacklesG, A.soloG, A.tfl, A.sacks, A.pd, A.defInt],
  DB: [A.tacklesG, A.soloG, A.pd, A.defInt, A.tfl],
  DEF: [A.tacklesG, A.soloG, A.tfl, A.sacks, A.pd, A.defInt],
  K: [A.fgPct, A.fgm, A.longFg, A.xpPct, A.kickPtsG],
  P: [A.puntAvg, A.longPunt, A.in20Pct, A.puntsG, A.tbPct],
  LS: [],
};

// ── National leaders ────────────────────────────────────────────────────────

export type CfbLeaderDefinition = {
  key: string;
  label: string;
  format: CfbFormat;
  value: (input: CfbMetricInput) => N;
  qualifies?: (input: CfbMetricInput) => boolean;
  minimum?: string;
};

const ratingQualified = (i: CfbMetricInput) => (i.stats.passing?.att ?? 0) >= 14 * i.teamGames;
const ypcQualified = (i: CfbMetricInput) => (i.stats.rushing?.att ?? 0) >= 8 * i.teamGames;
const puntQualified = (i: CfbMetricInput) => (i.stats.punting?.punts ?? 0) >= 3 * i.teamGames;

export const CFB_LEADERS: CfbLeaderDefinition[] = [
  {
    key: "passYds",
    label: "Passing yards",
    format: "int",
    value: (i) => i.stats.passing?.yds ?? null,
  },
  {
    key: "passTd",
    label: "Passing touchdowns",
    format: "int",
    value: (i) => i.stats.passing?.td ?? null,
  },
  {
    key: "rating",
    label: "Passer rating",
    format: "dec1",
    value: (i) => passerRating(i.stats.passing),
    qualifies: ratingQualified,
    minimum: "Minimum 14 pass attempts per team game",
  },
  {
    key: "rushYds",
    label: "Rushing yards",
    format: "int",
    value: (i) => i.stats.rushing?.yds ?? null,
  },
  {
    key: "rushTd",
    label: "Rushing touchdowns",
    format: "int",
    value: (i) => i.stats.rushing?.td ?? null,
  },
  {
    key: "ypc",
    label: "Yards per carry",
    format: "dec2",
    value: (i) => ratio(i.stats.rushing?.yds, i.stats.rushing?.att),
    qualifies: ypcQualified,
    minimum: "Minimum 8 carries per team game",
  },
  {
    key: "recYds",
    label: "Receiving yards",
    format: "int",
    value: (i) => i.stats.receiving?.yds ?? null,
  },
  {
    key: "rec",
    label: "Receptions",
    format: "int",
    value: (i) => i.stats.receiving?.rec ?? null,
  },
  {
    key: "recTd",
    label: "Receiving touchdowns",
    format: "int",
    value: (i) => i.stats.receiving?.td ?? null,
  },
  {
    key: "tackles",
    label: "Tackles",
    format: "int",
    value: (i) => i.stats.defense?.tackles ?? null,
  },
  {
    key: "sacks",
    label: "Sacks",
    format: "int",
    value: (i) => i.stats.defense?.sacks ?? null,
  },
  {
    key: "tfl",
    label: "Tackles for loss",
    format: "int",
    value: (i) => i.stats.defense?.tfl ?? null,
  },
  {
    key: "defInt",
    label: "Interceptions",
    format: "int",
    value: (i) => i.stats.interceptions?.int ?? null,
  },
  {
    key: "fgm",
    label: "Field goals made",
    format: "int",
    value: (i) => i.stats.kicking?.fgm ?? null,
  },
  {
    key: "puntAvg",
    label: "Yards per punt",
    format: "dec1",
    value: (i) => ratio(i.stats.punting?.yds, i.stats.punting?.punts),
    qualifies: puntQualified,
    minimum: "Minimum 3 punts per team game",
  },
];

/** Team-page leaders: the top players by the headline total of each phase. */
export const CFB_TEAM_LEADER_KEYS = ["passYds", "rushYds", "recYds", "tackles", "sacks", "defInt"];

/** The one or two headline numbers shown beside a player in roster tables. */
export function productionSummary(stats: CfbStats): { label: string; value: string }[] {
  const lines: { label: string; value: string; weight: number }[] = [];
  const add = (label: string, value: N | undefined, weight: number) => {
    if (typeof value === "number") lines.push({ label, value: formatCfb(value), weight });
  };
  add("Pass yds", stats.passing?.yds, (stats.passing?.att ?? 0) * 3);
  add("Rush yds", stats.rushing?.yds, (stats.rushing?.att ?? 0) * 2);
  add("Rec yds", stats.receiving?.yds, (stats.receiving?.rec ?? 0) * 3);
  add("Tackles", stats.defense?.tackles, (stats.defense?.tackles ?? 0) * 2);
  add("Sacks", stats.defense?.sacks, (stats.defense?.sacks ?? 0) * 6);
  add("INT", stats.interceptions?.int, (stats.interceptions?.int ?? 0) * 8);
  add("FG", stats.kicking?.fgm, (stats.kicking?.fga ?? 0) * 6 + 1);
  add("Punt avg", ratio(stats.punting?.yds, stats.punting?.punts), (stats.punting?.punts ?? 0) * 4);
  return lines
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 2)
    .map(({ label, value }) => ({ label, value }));
}

import type { FootballMetric, NflPlayer } from "../nfl-types";
import { percentileRank } from "./percentiles";

/** Peer groups for percentile comparison. Narrower than the display groups:
 * a cornerback is not ranked against defensive tackles. */
export const SPIDER_GROUPS = {
  QB: { label: "quarterbacks", positions: ["QB"] },
  RB: { label: "running backs", positions: ["RB", "FB", "HB", "TB"] },
  WR: { label: "wide receivers", positions: ["WR"] },
  TE: { label: "tight ends", positions: ["TE"] },
  DL: {
    label: "defensive linemen",
    positions: ["DE", "DT", "DL", "NT", "EDGE"],
  },
  LB: { label: "linebackers", positions: ["LB", "ILB", "OLB", "MLB"] },
  DB: {
    label: "defensive backs",
    positions: ["CB", "DB", "S", "SAF", "FS", "SS"],
  },
  K: { label: "kickers", positions: ["K", "PK"] },
  P: { label: "punters", positions: ["P"] },
} as const;
export type SpiderGroup = keyof typeof SPIDER_GROUPS;
export function spiderGroup(position?: string | null): SpiderGroup | undefined {
  const normalized = position?.trim().toUpperCase() ?? "";
  return (Object.keys(SPIDER_GROUPS) as SpiderGroup[]).find((group) =>
    (SPIDER_GROUPS[group].positions as readonly string[]).includes(normalized),
  );
}

type Lookup = (key: string) => number | null;
type AxisDefinition = {
  key: string;
  label: string;
  short: string;
  /** What the value counts, written after it: "yds", "yds/att". A percentage
   * carries its own sign, so a rate formatted as one has none. */
  unit?: string;
  /** Observed value; null when an input is unavailable. Never an inferred zero. */
  value: (get: Lookup) => number | null;
  /** Rate statistics rank only among players with a meaningful sample. */
  sample?: { key: string; minimum: number; unit: string };
  lowerIsBetter?: boolean;
  format?: (value: number) => string;
};
const total = (key: string, label: string, unit: string, short = label): AxisDefinition => ({
  key,
  label,
  short,
  unit,
  value: (get) => get(key),
});
const ratio = (numerator: number | null, denominator: number | null, scale = 1) =>
  numerator === null || denominator === null || denominator <= 0
    ? null
    : (numerator / denominator) * scale;
const percent = (value: number) => `${value.toFixed(1)}%`;
const decimal = (value: number) => value.toFixed(1);
const defense: AxisDefinition[] = [
  total("soloTackles", "Solo tackles", "tkl", "Tackles"),
  total("tacklesForLoss", "Tackles for loss", "TFL", "TFL"),
  total("sacks", "Sacks", "sacks"),
  total("QBHits", "QB hits", "hits"),
  total("defensiveInterceptions", "Interceptions", "INT", "INT"),
  total("passesDefended", "Passes defended", "PD", "PD"),
];
const receiving: AxisDefinition[] = [
  total("receptions", "Receptions", "rec", "Rec"),
  total("receivingYards", "Receiving yards", "yds", "Rec yds"),
  total("receivingTouchdowns", "Receiving touchdowns", "TD", "Rec TD"),
  {
    key: "yardsPerReception",
    label: "Yards per reception",
    short: "Yds/rec",
    unit: "yds/rec",
    value: (get) => ratio(get("receivingYards"), get("receptions")),
    sample: { key: "receptions", minimum: 10, unit: "receptions" },
    format: decimal,
  },
  {
    key: "catchRate",
    label: "Catch rate",
    short: "Catch %",
    value: (get) => ratio(get("receptions"), get("receivingTargets"), 100),
    sample: { key: "receivingTargets", minimum: 15, unit: "targets" },
    format: percent,
  },
  total("receivingTargets", "Targets", "tgt"),
];
export const SPIDER_AXES: Record<SpiderGroup, AxisDefinition[]> = {
  QB: [
    total("passingYards", "Passing yards", "yds", "Pass yds"),
    total("passingTouchdowns", "Passing touchdowns", "TD", "Pass TD"),
    {
      key: "completionRate",
      label: "Completion rate",
      short: "Comp %",
      value: (get) => ratio(get("completions"), get("passingAttempts"), 100),
      sample: { key: "passingAttempts", minimum: 50, unit: "attempts" },
      format: percent,
    },
    {
      key: "yardsPerAttempt",
      label: "Yards per attempt",
      short: "Yds/att",
      unit: "yds/att",
      value: (get) => ratio(get("passingYards"), get("passingAttempts")),
      sample: { key: "passingAttempts", minimum: 50, unit: "attempts" },
      format: decimal,
    },
    {
      key: "interceptionRate",
      label: "Interception rate",
      short: "INT %",
      value: (get) => ratio(get("interceptions"), get("passingAttempts"), 100),
      sample: { key: "passingAttempts", minimum: 50, unit: "attempts" },
      lowerIsBetter: true,
      format: percent,
    },
    total("rushingYards", "Rushing yards", "yds", "Rush yds"),
  ],
  RB: [
    total("rushingYards", "Rushing yards", "yds", "Rush yds"),
    {
      key: "yardsPerCarry",
      label: "Yards per carry",
      short: "Yds/car",
      unit: "yds/car",
      value: (get) => ratio(get("rushingYards"), get("rushingAttempts")),
      sample: { key: "rushingAttempts", minimum: 25, unit: "carries" },
      format: decimal,
    },
    total("rushingTouchdowns", "Rushing touchdowns", "TD", "Rush TD"),
    total("receptions", "Receptions", "rec", "Rec"),
    total("receivingYards", "Receiving yards", "yds", "Rec yds"),
    total("receivingTouchdowns", "Receiving touchdowns", "TD", "Rec TD"),
  ],
  WR: receiving,
  TE: receiving,
  DL: defense,
  LB: defense,
  DB: defense,
  K: [
    total("fieldGoalsMade", "Field goals made", "FG", "FG made"),
    total("fieldGoalAttempts", "Field goal attempts", "att", "FG att"),
    {
      key: "fieldGoalRate",
      label: "Field goal rate",
      short: "FG %",
      value: (get) => ratio(get("fieldGoalsMade"), get("fieldGoalAttempts"), 100),
      sample: { key: "fieldGoalAttempts", minimum: 5, unit: "attempts" },
      format: percent,
    },
    total("extraPointsMade", "Extra points made", "XP", "XP made"),
    {
      key: "extraPointRate",
      label: "Extra point rate",
      short: "XP %",
      value: (get) => ratio(get("extraPointsMade"), get("extraPointAttempts"), 100),
      sample: { key: "extraPointAttempts", minimum: 5, unit: "attempts" },
      format: percent,
    },
  ],
  P: [
    total("punts", "Punts", "punts"),
    total("puntYards", "Punt yards", "yds", "Punt yds"),
    {
      key: "yardsPerPunt",
      label: "Yards per punt",
      short: "Yds/punt",
      unit: "yds/punt",
      value: (get) => ratio(get("puntYards"), get("punts")),
      sample: { key: "punts", minimum: 10, unit: "punts" },
      format: decimal,
    },
    total("puntsInside20", "Punts inside the 20", "punts", "Inside 20"),
    {
      key: "inside20Rate",
      label: "Inside-20 rate",
      short: "In-20 %",
      value: (get) => ratio(get("puntsInside20"), get("punts"), 100),
      sample: { key: "punts", minimum: 10, unit: "punts" },
      format: percent,
    },
  ],
};

const integer = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
function lookup(metrics: readonly FootballMetric[]): Lookup {
  // Regular-season totals only; provider enrichment categories are not peers' inputs.
  const values = new Map<string, number | null>();
  for (const metric of metrics)
    if (
      !/^(?:ngs|pfr)_|^season:|^draft$|^combine$/.test(metric.category) &&
      !values.has(metric.key)
    )
      values.set(metric.key, metric.value);
  return (key) => {
    const value = values.get(key);
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  };
}
export type SpiderObservation = { value: number | null; qualified: boolean };
/** One player's observed axis values for their peer group. */
export function spiderObservations(
  group: SpiderGroup,
  metrics: readonly FootballMetric[],
): Record<string, SpiderObservation> {
  const get = lookup(metrics);
  return Object.fromEntries(
    SPIDER_AXES[group].map((axis) => {
      const value = axis.value(get);
      const sample = axis.sample ? get(axis.sample.key) : null;
      return [
        axis.key,
        {
          value: value !== null && Number.isFinite(value) ? value : null,
          qualified: !axis.sample || (sample !== null && sample >= axis.sample.minimum),
        },
      ];
    }),
  );
}
export type SpiderPeers = {
  group: SpiderGroup;
  season: number;
  /** Players in the group with at least one recorded regular-season game. */
  players: number;
  /** Ascending qualified observations per axis key. */
  distributions: Record<string, number[]>;
};
/** Season-wide distributions for one peer group, from published REG totals. */
export function spiderPeers(
  group: SpiderGroup,
  season: number,
  players: readonly Pick<NflPlayer, "position" | "games" | "summaryMetrics">[],
): SpiderPeers {
  const distributions: Record<string, number[]> = Object.fromEntries(
    SPIDER_AXES[group].map((axis) => [axis.key, []]),
  );
  let count = 0;
  for (const player of players) {
    if (spiderGroup(player.position) !== group || !player.games) continue;
    count++;
    const observed = spiderObservations(group, player.summaryMetrics ?? []);
    for (const [key, observation] of Object.entries(observed))
      if (observation.value !== null && observation.qualified)
        distributions[key].push(observation.value);
  }
  for (const values of Object.values(distributions)) values.sort((a, b) => a - b);
  return { group, season, players: count, distributions };
}
export type SpiderAxis = {
  key: string;
  label: string;
  short?: string;
  display: string;
  /** Written after `display` when there is a value to label. */
  unit?: string;
  /** 0–100 among qualified peers, higher is better. Null: unavailable or unqualified. */
  percentile: number | null;
  note?: string;
};
/** Fewer than this many qualified peers is not a distribution worth ranking against. */
export const MIN_SPIDER_PEERS = 5;
export function spiderAxes(metrics: readonly FootballMetric[], peers: SpiderPeers): SpiderAxis[] {
  const observed = spiderObservations(peers.group, metrics);
  return SPIDER_AXES[peers.group].map((axis) => {
    const { value, qualified } = observed[axis.key];
    const population = peers.distributions[axis.key] ?? [];
    const display = value === null ? "—" : (axis.format ?? integer.format)(value);
    const base = {
      key: axis.key,
      label: axis.label,
      short: axis.short,
      display,
      ...(value !== null && axis.unit ? { unit: axis.unit } : {}),
    };
    if (value === null) return { ...base, percentile: null, note: "Not recorded" };
    if (!qualified)
      return {
        ...base,
        percentile: null,
        note: `Below ${axis.sample!.minimum} ${axis.sample!.unit}`,
      };
    if (population.length < MIN_SPIDER_PEERS)
      return { ...base, percentile: null, note: "Too few peers" };
    const rank = percentileRank(population, value);
    return {
      ...base,
      percentile: Math.round(axis.lowerIsBetter ? 100 - rank : rank),
      ...(axis.lowerIsBetter ? { note: "Lower is better; rank inverted" } : {}),
    };
  });
}

/** Send one player's ranks, never the full distribution for every peer. */
export function playerRanks(metrics: readonly FootballMetric[], peers: SpiderPeers | null) {
  return peers?.players
    ? { group: peers.group, players: peers.players, axes: spiderAxes(metrics, peers) }
    : null;
}

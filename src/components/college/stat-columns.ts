import {
  CFB_STAT_TABLES,
  isCfbGroup,
  type CfbCategory,
  type CfbGroup,
  type CfbStats,
} from "@/lib/cfb/metrics";
import { cfbStatKind } from "@/lib/format";
import type {
  CategoryId,
  Lookup,
  StatCategory,
  StatColumn,
  StatRef,
} from "@/components/nfl/stat-columns";

/**
 * College statistics in the NFL tables' vocabulary, so both leagues share one
 * table component, one abbreviation per column and one precision per kind.
 * Interceptions join Defense and kick and punt returns become Returns, the
 * same categories the NFL pages use.
 */
const MERGE: Record<CfbCategory, { id: CategoryId; label: string; prefix?: string }> = {
  passing: { id: "passing", label: "Passing" },
  rushing: { id: "rushing", label: "Rushing" },
  receiving: { id: "receiving", label: "Receiving" },
  defense: { id: "defense", label: "Defense" },
  interceptions: { id: "defense", label: "Defense", prefix: "INT" },
  fumbles: { id: "fumbles", label: "Fumbles" },
  kicking: { id: "kicking", label: "Kicking" },
  punting: { id: "punting", label: "Punting" },
  kickReturns: { id: "returns", label: "Returns", prefix: "KR" },
  puntReturns: { id: "returns", label: "Returns", prefix: "PR" },
};

function isCategory(key: string): key is CfbCategory {
  return Object.hasOwn(MERGE, key);
}

function finite(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function observed(stats: CfbStats | null | undefined, category: CfbCategory, field: string) {
  const line: Readonly<Record<string, number | null | undefined>> | undefined = stats?.[category];
  return finite(line?.[field]);
}

/** A lookup over one stat line: `get("passing.yds")`. */
export function cfbLookup(stats: CfbStats | null | undefined): Lookup {
  const get: Lookup = (key) => {
    const [category, field, extra] = key.split(".");
    if (!isCategory(category) || !field || extra !== undefined) return null;
    return observed(stats, category, field);
  };
  if (stats) rebuilt.set(get, stats);
  return get;
}

/** Both reconstruction and aggregation must cover every field, but a category
 * without an observation stays absent. */
function buildStats(read: (category: CfbCategory, field: string) => number | null): CfbStats {
  const stats: CfbStats = {
    passing: { cmp: null, att: null, yds: null, td: null, int: null },
    rushing: { att: null, yds: null, td: null, long: null },
    receiving: { rec: null, yds: null, td: null, long: null },
    defense: {
      tackles: null,
      solo: null,
      sacks: null,
      tfl: null,
      pd: null,
      hurries: null,
      td: null,
    },
    interceptions: { int: null, yds: null, td: null },
    fumbles: { fum: null, lost: null, rec: null },
    kicking: { fgm: null, fga: null, long: null, xpm: null, xpa: null, pts: null },
    punting: { punts: null, yds: null, long: null, in20: null, tb: null },
    kickReturns: { ret: null, yds: null, td: null, long: null },
    puntReturns: { ret: null, yds: null, td: null, long: null },
  } satisfies Required<CfbStats>;
  for (const category of Object.keys(stats)) {
    if (!isCategory(category)) continue;
    const line: Record<string, number | null> | undefined = stats[category];
    if (!line) continue;
    let seen = false;
    for (const field of Object.keys(line)) {
      const value = read(category, field);
      if (value === null || !Number.isFinite(value)) continue;
      line[field] = value;
      seen = true;
    }
    if (!seen) delete stats[category];
  }
  return stats;
}

const rebuilt = new WeakMap<Lookup, CfbStats>();
function statsOf(get: Lookup): CfbStats {
  const known = rebuilt.get(get);
  if (known) return known;
  const result = buildStats((category, field) => get(`${category}.${field}`));
  rebuilt.set(get, result);
  return result;
}

/** Sums stat lines (career, team totals); longest plays take the maximum. */
export function sumStats(lines: readonly (CfbStats | null | undefined)[]): CfbStats {
  return buildStats((category, field) => {
    let value: number | null = null;
    for (const stats of lines) {
      const part = observed(stats, category, field);
      if (part === null) continue;
      value = value === null ? part : field === "long" ? Math.max(value, part) : value + part;
    }
    return value;
  });
}

function columnAbbr(label: string, prefix?: string) {
  if (!prefix) return label;
  return label === "RET" || label === prefix ? prefix : `${prefix} ${label}`;
}

const SHORT: Record<string, string> = {
  "passing.cmp": "Cmp",
  "passing.att": "Att",
  "passing.pct": "Cmp %",
  "passing.yds": "Pass yds",
  "passing.ypa": "Yds/att",
  "passing.td": "Pass TD",
  "passing.int": "INT",
  "passing.rtg": "Rating",
  "rushing.att": "Carries",
  "rushing.yds": "Rush yds",
  "rushing.ypc": "Yds/carry",
  "rushing.td": "Rush TD",
  "receiving.rec": "Rec",
  "receiving.yds": "Rec yds",
  "receiving.ypr": "Yds/rec",
  "receiving.td": "Rec TD",
  "receiving.long": "Long",
  "defense.tackles": "Tackles",
  "defense.solo": "Solo",
  "defense.tfl": "TFL",
  "defense.sacks": "Sacks",
  "defense.pd": "PD",
  "defense.hurries": "QB hurries",
  "interceptions.int": "INT",
  "kicking.fgm": "FG made",
  "kicking.fga": "FG att",
  "kicking.pct": "FG %",
  "kicking.long": "Long FG",
  "kicking.xpm": "XP made",
  "kicking.pts": "Points",
  "punting.punts": "Punts",
  "punting.avg": "Avg",
  "punting.long": "Long",
  "punting.in20": "Inside 20",
  "punting.tb": "Touchbacks",
};

const byCategory = new Map<CategoryId, StatCategory>();
const byId = new Map<string, StatRef>();
for (const table of CFB_STAT_TABLES) {
  const merge = MERGE[table.key];
  let category = byCategory.get(merge.id);
  if (!category) {
    category = { id: merge.id, label: merge.label, columns: [] };
    byCategory.set(merge.id, category);
  }
  for (const source of table.columns) {
    const id = `${table.key}.${source.key}`;
    const column: StatColumn = {
      id,
      abbr: columnAbbr(source.label, merge.prefix),
      label: source.title,
      short: SHORT[id] ?? source.title,
      kind: source.key === "rtg" ? "rating" : cfbStatKind(source.format),
      value: (get) => finite(source.value(statsOf(get))),
    };
    category.columns.push(column);
    byId.set(id, { category, column });
  }
}

/** Every college category, in table order. */
export const CFB_CATEGORIES: StatCategory[] = [...byCategory.values()];

export function cfbStat(id: string): StatRef {
  const ref = byId.get(id);
  if (!ref) throw new Error(`Unknown college statistic ${id}`);
  return ref;
}
const refs = (...ids: string[]) => ids.map(cfbStat);

const DEFENSE = refs(
  "defense.tackles",
  "defense.solo",
  "defense.tfl",
  "defense.sacks",
  "defense.pd",
  "defense.hurries",
  "interceptions.int",
);
const RECEIVER = refs(
  "receiving.rec",
  "receiving.yds",
  "receiving.ypr",
  "receiving.td",
  "receiving.long",
  "rushing.yds",
);
/** One row of a browse or roster table: the group's headline columns. */
const LINES: Record<CfbGroup, StatRef[]> = {
  QB: refs(
    "passing.cmp",
    "passing.att",
    "passing.pct",
    "passing.yds",
    "passing.ypa",
    "passing.td",
    "passing.int",
    "passing.rtg",
    "rushing.yds",
    "rushing.td",
  ),
  RB: refs(
    "rushing.att",
    "rushing.yds",
    "rushing.ypc",
    "rushing.td",
    "receiving.rec",
    "receiving.yds",
    "receiving.td",
  ),
  WR: RECEIVER,
  TE: RECEIVER,
  REC: RECEIVER,
  OL: [],
  DL: DEFENSE,
  LB: DEFENSE,
  DB: DEFENSE,
  DEF: DEFENSE,
  K: refs(
    "kicking.fgm",
    "kicking.fga",
    "kicking.pct",
    "kicking.long",
    "kicking.xpm",
    "kicking.xpa",
    "kicking.pts",
  ),
  P: refs(
    "punting.punts",
    "punting.yds",
    "punting.avg",
    "punting.long",
    "punting.in20",
    "punting.tb",
  ),
  LS: [],
};
/** Mixed positions: the headline total of every phase. */
const ALL = refs(
  "passing.yds",
  "passing.td",
  "rushing.yds",
  "rushing.td",
  "receiving.rec",
  "receiving.yds",
  "receiving.td",
  "defense.tackles",
  "defense.sacks",
  "interceptions.int",
);

export function lineStats(group: string | null | undefined): StatRef[] {
  return isCfbGroup(group) ? LINES[group] : ALL;
}

/** The key-stat strip of a profile header. */
const KEY: Partial<Record<CfbGroup, string[]>> = {
  QB: ["passing.yds", "passing.td", "passing.int", "passing.pct", "passing.rtg", "rushing.yds"],
  RB: [
    "rushing.yds",
    "rushing.ypc",
    "rushing.td",
    "receiving.rec",
    "receiving.yds",
    "receiving.td",
  ],
  WR: ["receiving.rec", "receiving.yds", "receiving.ypr", "receiving.td", "receiving.long"],
  DL: ["defense.tackles", "defense.tfl", "defense.sacks", "defense.hurries", "defense.pd"],
  LB: ["defense.tackles", "defense.solo", "defense.tfl", "defense.sacks", "interceptions.int"],
  DB: ["defense.tackles", "defense.solo", "defense.pd", "interceptions.int", "defense.tfl"],
  K: ["kicking.fgm", "kicking.fga", "kicking.pct", "kicking.long", "kicking.xpm", "kicking.pts"],
  P: ["punting.punts", "punting.avg", "punting.long", "punting.in20", "punting.tb"],
};
KEY.TE = KEY.WR;
KEY.REC = KEY.WR;
KEY.DEF = KEY.LB;
export function keyStats(group: string | null | undefined): StatRef[] {
  return isCfbGroup(group) ? (KEY[group] ?? []).map(cfbStat) : [];
}

const PREFERRED: Partial<Record<CfbGroup, CategoryId[]>> = {
  QB: ["passing", "rushing"],
  RB: ["rushing", "receiving"],
  WR: ["receiving", "rushing"],
  TE: ["receiving", "rushing"],
  REC: ["receiving", "rushing"],
  DL: ["defense"],
  LB: ["defense"],
  DB: ["defense"],
  DEF: ["defense"],
  K: ["kicking"],
  P: ["punting"],
};
/** The group's own categories first, then any other category it recorded. */
export function categoriesFor(group: string | null | undefined, lookups: Lookup[]): StatCategory[] {
  const recorded = (category: StatCategory) =>
    category.columns.some((column) => lookups.some((get) => column.value(get) !== null));
  const preferred = isCfbGroup(group) ? (PREFERRED[group] ?? []) : [];
  const first = preferred.flatMap((id) => {
    const category = byCategory.get(id);
    return category && recorded(category) ? [category] : [];
  });
  return [...first, ...CFB_CATEGORIES.filter((c) => !preferred.includes(c.id) && recorded(c))];
}

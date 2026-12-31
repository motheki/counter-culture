import { getNflLeaders } from "@/lib/nfl-server";
import type { StatKind } from "@/lib/format";

/**
 * The leaders pages read through this one adapter, backed by the leaders query
 * (precomputed per season at publication, rate statistics among qualified
 * players only). One cached read per season serves every board.
 */
export type NflLeaderRow = {
  rank: number;
  playerId: string;
  name: string;
  /** Team abbreviation as published. */
  team: string | null;
  position: string;
  value: number;
};
export type NflLeaderBoard = {
  key: string;
  label: string;
  kind: StatKind;
  rows: NflLeaderRow[];
};
type BoardDefinition = { key: string; label: string; kind: StatKind };
export type NflLeaderGroup = {
  id: string;
  label: string;
  boards: BoardDefinition[];
};

const board = (key: string, label: string, kind: StatKind = "count"): BoardDefinition => ({
  key,
  label,
  kind,
});

export const LEADER_GROUPS: NflLeaderGroup[] = [
  {
    id: "passing",
    label: "Passing",
    boards: [
      board("passingYards", "Passing yards"),
      board("passingTds", "Passing touchdowns"),
      board("completionPercentage", "Completion percentage", "percent"),
      board("yardsPerPassAttempt", "Yards per pass attempt", "average"),
    ],
  },
  {
    id: "rushing",
    label: "Rushing",
    boards: [
      board("rushingYards", "Rushing yards"),
      board("rushingTds", "Rushing touchdowns"),
      board("yardsPerCarry", "Yards per carry", "average"),
      board("rushingAttempts", "Rushing attempts"),
    ],
  },
  {
    id: "receiving",
    label: "Receiving",
    boards: [
      board("receivingYards", "Receiving yards"),
      board("receptions", "Receptions"),
      board("receivingTds", "Receiving touchdowns"),
      board("yardsPerReception", "Yards per reception", "average"),
    ],
  },
  {
    id: "defense",
    label: "Defense",
    boards: [
      board("sacks", "Sacks"),
      board("soloTackles", "Solo tackles"),
      board("tacklesForLoss", "Tackles for loss"),
      board("defensiveInterceptions", "Defensive interceptions"),
      board("passesDefended", "Passes defended"),
      board("QBHits", "Quarterback hits"),
    ],
  },
  {
    id: "special",
    label: "Special teams",
    boards: [
      board("fieldGoalsMade", "Field goals made"),
      board("fieldGoalPercentage", "Field goal percentage", "percent"),
      board("puntYards", "Punt yards"),
      board("kickReturnYards", "Kick return yards"),
    ],
  },
];

/** Every board key the pages show, read in one leaders query per season. */
const ALL_KEYS = [
  ...new Set([
    ...LEADER_GROUPS.flatMap((group) => group.boards.map((definition) => definition.key)),
    "passingYards",
    "rushingYards",
    "receivingYards",
    "sacks",
  ]),
];

/** Every board the pages show, as stored. One cached read per season serves every reader. */
export async function getNflLeaderCategories(season: number) {
  const leaders = await getNflLeaders({ season, keys: ALL_KEYS, limit: 10 });
  return leaders?.season === season ? leaders.categories : [];
}

/** A failed read gives empty boards for this request only; failures are never cached. */
async function readBoards(
  definitions: BoardDefinition[],
  season: number,
): Promise<NflLeaderBoard[]> {
  const categories = await getNflLeaderCategories(season).catch(() => []);
  const byKey = new Map(categories.map((category) => [category.key, category]));
  return definitions.map((definition) => ({
    ...definition,
    rows: (byKey.get(definition.key)?.rows ?? []).map((row) => ({
      rank: row.rank,
      playerId: row.playerId,
      name: row.name,
      team: row.team,
      position: row.position,
      value: row.value,
    })),
  }));
}

/** Boards for the given groups (all by default), each ranked highest first. */
export async function getNflLeaderBoards(
  season: number,
  groups: string[] = LEADER_GROUPS.map((group) => group.id),
): Promise<{ id: string; label: string; boards: NflLeaderBoard[] }[]> {
  return Promise.all(
    LEADER_GROUPS.filter((group) => groups.includes(group.id)).map(async (group) => ({
      id: group.id,
      label: group.label,
      boards: await readBoards(group.boards, season),
    })),
  );
}

/** A few headline boards, for overview pages. */
export async function getNflHeadlineBoards(season: number): Promise<NflLeaderBoard[]> {
  return readBoards(
    [
      board("passingYards", "Passing yards"),
      board("rushingYards", "Rushing yards"),
      board("receivingYards", "Receiving yards"),
      board("sacks", "Sacks"),
    ],
    season,
  );
}

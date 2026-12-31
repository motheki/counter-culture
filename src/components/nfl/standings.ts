import type { NflGame, NflTeam } from "@/lib/nfl-types";
import { formatRecord } from "@/lib/format";

export type Record3 = { w: number; l: number; t: number };
export type Standing = {
  team: NflTeam;
  overall: Record3;
  home: Record3;
  away: Record3;
  division: Record3;
  pointsFor: number;
  pointsAgainst: number;
  /** Most recent completed results first, e.g. ["W", "W", "L"]. */
  recent: ("W" | "L" | "T")[];
  rank: number;
};
export type DivisionTable = {
  conference: string;
  division: string;
  teams: Standing[];
};

const empty = (): Record3 => ({ w: 0, l: 0, t: 0 });
export const winPct = (r: Record3) => {
  const games = r.w + r.l + r.t;
  return games ? (r.w + r.t / 2) / games : 0;
};
export const played = (r: Record3) => r.w + r.l + r.t;

/**
 * Regular-season standings from completed games with both scores. Ties in
 * win percentage fall back to point differential, then name: a simple,
 * stated order, not the NFL's tiebreaking procedure.
 */
function records(teams: NflTeam[], games: NflGame[]): Map<string, Standing> {
  const rows = new Map<string, Standing>(
    teams.map((team) => [
      team.id,
      {
        team,
        overall: empty(),
        home: empty(),
        away: empty(),
        division: empty(),
        pointsFor: 0,
        pointsAgainst: 0,
        recent: [],
        rank: 0,
      },
    ]),
  );
  const finished = games
    .filter(
      (game) =>
        game.seasonType === "REG" &&
        game.completed &&
        game.homeScore !== null &&
        game.awayScore !== null,
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  for (const game of finished) {
    const home = rows.get(game.homeTeam);
    const away = rows.get(game.awayTeam);
    const sameDivision =
      home?.team.division && away?.team.division && home.team.division === away.team.division;
    for (const [row, own, other, side] of [
      [home, game.homeScore!, game.awayScore!, "home"],
      [away, game.awayScore!, game.homeScore!, "away"],
    ] as const) {
      if (!row) continue;
      const key = own > other ? "w" : own < other ? "l" : "t";
      row.overall[key]++;
      row[side][key]++;
      if (sameDivision) row.division[key]++;
      row.pointsFor += own;
      row.pointsAgainst += other;
      row.recent.push(key === "w" ? "W" : key === "l" ? "L" : "T");
    }
  }
  return rows;
}

export function standings(teams: NflTeam[], games: NflGame[]) {
  const rows = records(teams, games);
  for (const table of divisions([...rows.values()]))
    table.teams.forEach((row, index) => (row.rank = index + 1));
  return rows;
}

/** The standings grids need one row per club, without its full schedule or form history. */
export function divisionStandings(teams: NflTeam[], games: NflGame[]) {
  return divisions([...records(teams, games).values()]).map(({ division, teams }) => ({
    division,
    teams: teams.map(({ team, overall, pointsFor, pointsAgainst }) => ({
      team,
      overall,
      pointsFor,
      pointsAgainst,
    })),
  }));
}

function compare(a: Standing, b: Standing) {
  return (
    winPct(b.overall) - winPct(a.overall) ||
    b.pointsFor - b.pointsAgainst - (a.pointsFor - a.pointsAgainst) ||
    a.team.name.localeCompare(b.team.name)
  );
}

const CONFERENCES = ["AFC", "NFC"];
const REGIONS = ["East", "North", "South", "West"];

/** Division tables in a stable order: AFC East … NFC West, unknowns last. */
export function divisions(rows: Standing[]): DivisionTable[] {
  const groups = new Map<string, Standing[]>();
  for (const row of rows) {
    const key = row.team.division ?? "Other";
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const order = (name: string) => {
    const conference = CONFERENCES.findIndex((value) => name.startsWith(value));
    const region = REGIONS.findIndex((value) => name.endsWith(value));
    return (conference < 0 ? 9 : conference) * 10 + (region < 0 ? 9 : region);
  };
  return [...groups.entries()]
    .sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b))
    .map(([division, teams]) => ({
      conference: teams[0]?.team.conference ?? "",
      division,
      teams: teams.sort(compare),
    }));
}

export function formatRecord3(r: Record3) {
  return formatRecord(r.w, r.l, r.t);
}
export function signed(value: number) {
  return value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : "0";
}
export function ordinalRank(rank: number) {
  return `${rank}${rank === 1 ? "st" : rank === 2 ? "nd" : rank === 3 ? "rd" : "th"}`;
}

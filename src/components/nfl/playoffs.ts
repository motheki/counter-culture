import type { NflGame, NflTeam } from "@/lib/nfl-types";
import {
  bracketWinner,
  buildBracket,
  type Bracket,
  type BracketGame,
  type BracketSide,
} from "@/lib/football/bracket";
import { gameHref } from "@/components/nfl-ui";
import { played, standings, winPct } from "@/components/nfl/standings";

export const NFL_ROUNDS = [
  { key: "wildcard", label: "Wild Card", short: "WC" },
  { key: "divisional", label: "Divisional", short: "DIV" },
  { key: "conference", label: "Conference Championships", short: "CONF" },
  { key: "superbowl", label: "Super Bowl", short: "SB" },
] as const;
export type NflRound = (typeof NFL_ROUNDS)[number];

/** NFLverse flattens WC, DIV, CON and SB into POST, but keeps the schedule
 * week. A missing Wild Card week must not turn a divisional game into one. */
const wildCardWeek = (season: number) => (season >= 2021 ? 19 : 18);

export function nflRound(game: NflGame): NflRound | undefined {
  if (game.seasonType !== "POST" || game.season < 1999) return;
  return NFL_ROUNDS[game.week - wildCardWeek(game.season)];
}

export function nflPlayoffRounds(games: readonly NflGame[]): Map<number, NflRound> | null {
  const weeks = [
    ...new Set(games.filter((game) => game.seasonType === "POST").map((game) => game.week)),
  ].sort((a, b) => a - b);
  if (!weeks.length) return new Map();
  const season = games[0].season;
  // The 1982 strike tournament and pre-1978 seasons had a different format.
  if (season < 1978 || season === 1982 || games.some((game) => game.season !== season)) return null;
  // Older and abbreviated schedules count on from their own last regular week.
  const regular = Math.max(0, ...games.filter((g) => g.seasonType === "REG").map((g) => g.week));
  const first =
    season >= 1999 && weeks[0] >= 18 ? wildCardWeek(season) : regular ? regular + 1 : weeks[0];
  if (weeks[0] < first || weeks.at(-1)! >= first + NFL_ROUNDS.length) return null;
  return new Map(weeks.map((week) => [week, NFL_ROUNDS[week - first]]));
}

const expectedGames = (season: number) => (season >= 2020 ? [6, 4, 2, 1] : [4, 4, 2, 1]);
type TeamIndex = Map<string, NflTeam>;
type Records = Map<string, number>;

/** Partial records cannot settle seeds. Never break a tie with the standings
 * table's display ordering (point differential, then team name). */
function records(games: readonly NflGame[], teams: readonly NflTeam[]): Records {
  const count = games[0].season >= 2021 ? 17 : 16;
  const result = new Map<string, number>();
  for (const [id, { overall }] of standings([...teams], [...games])) {
    if (played(overall) === count) result.set(id, winPct(overall));
  }
  return result;
}

/** Each division missing a Wild Card host sent its champion straight to
 * the Divisional Round. Once that round is scheduled, its field is definitive. */
function byes(
  wild: NflGame[],
  divisional: NflGame[],
  teams: NflTeam[],
  byId: TeamIndex,
  pct: Records,
): NflTeam[] {
  if (!wild.length || wild[0].season < 2002) return [];
  const count = expectedGames(wild[0].season)[0] / 2;
  const playing = new Set(wild.flatMap((game) => [game.awayTeam, game.homeTeam]));
  if (wild.length !== count || playing.size !== 2 * count) return [];
  const resting = divisional
    .flatMap((game) => [game.awayTeam, game.homeTeam])
    .filter((id) => !playing.has(id));
  if (resting.length)
    return resting.length === 4 - count ? teams.filter((team) => resting.includes(team.id)) : [];
  const hosting = new Set(wild.map((game) => byId.get(game.homeTeam)?.division));
  const divisions = new Set(teams.map((team) => team.division));
  if (hosting.size !== count || divisions.size !== 4 || divisions.has(null)) return [];
  const result: NflTeam[] = [];
  for (const division of divisions) {
    if (hosting.has(division)) continue;
    const candidates = teams.filter((team) => team.division === division && !playing.has(team.id));
    if (!candidates.length || candidates.some((team) => !pct.has(team.id))) continue;
    const best = Math.max(...candidates.map((team) => pct.get(team.id)!));
    const winners = candidates.filter((team) => pct.get(team.id) === best);
    if (winners.length === 1) result.push(winners[0]);
  }
  return result;
}

function conferenceOf(game: NflGame, byId: TeamIndex) {
  const home = byId.get(game.homeTeam)?.conference;
  const away = byId.get(game.awayTeam)?.conference;
  return home && home === away ? home : null;
}

function field(
  games: readonly NflGame[],
  teams: readonly NflTeam[],
  rounds: Map<number, NflRound>,
) {
  const byId = new Map(teams.map((team) => [team.id, team]));
  const pct = records(games, teams);
  const playoff = games.filter((game) => game.seasonType === "POST");
  const groups = [
    ...new Set(teams.flatMap((team) => (team.conference ? [team.conference] : []))),
  ].sort();
  const conferences = groups.map((group) => {
    const conference = playoff.filter((game) => conferenceOf(game, byId) === group);
    const wild = conference.filter((game) => rounds.get(game.week) === NFL_ROUNDS[0]);
    const divisional = conference.filter((game) => rounds.get(game.week) === NFL_ROUNDS[1]);
    const clubs = teams.filter((team) => team.conference === group);
    const orders = games[0].season >= 2020 ? seedOrders(wild, pct) : [];
    return { group, orders, resting: byes(wild, divisional, clubs, byId, pct) };
  });
  return { byId, playoff, conferences };
}

export function nflByes(games: readonly NflGame[], teams: readonly NflTeam[]): NflTeam[] {
  const rounds = nflPlayoffRounds(games);
  return rounds?.size ? field(games, teams, rounds).conferences.flatMap((c) => c.resting) : [];
}

/** In order of host seed 2, 3, 4, the visitors are 7, 6, 5. Retain every
 * order consistent with both sets of records, including unresolved ties. */
function seedOrders(wild: NflGame[], pct: Records) {
  if (wild.length !== 3) return [];
  const ids = new Set(wild.flatMap((game) => [game.homeTeam, game.awayTeam]));
  if (ids.size !== 6) return [];
  function outranks(a: string, b: string) {
    return pct.has(a) && pct.has(b) && pct.get(a)! > pct.get(b)!;
  }
  const conflicts = (earlier: NflGame, later: NflGame) =>
    outranks(later.homeTeam, earlier.homeTeam) || outranks(earlier.awayTeam, later.awayTeam);
  const orders: Map<string, number>[] = [];
  for (const first of wild) {
    for (const second of wild) {
      if (first === second) continue;
      const third = wild.find((game) => game !== first && game !== second)!;
      const order = [first, second, third];
      if (conflicts(first, second) || conflicts(first, third) || conflicts(second, third)) continue;
      const seeds = new Map<string, number>();
      order.forEach((game, index) => {
        seeds.set(game.homeTeam, index + 2);
        seeds.set(game.awayTeam, 7 - index);
      });
      orders.push(seeds);
    }
  }
  return orders;
}

function winner(game: BracketGame): BracketSide | null {
  const index = bracketWinner(game);
  return index === null ? null : { ...game.sides[index]!, score: null };
}

const open = (
  group: string | null,
  round: number,
  slot: number,
  sides: BracketGame["sides"],
  placeholders: [string, string],
): BracketGame => ({
  id: `open-${group}-${round}-${slot}`,
  round,
  group,
  label: group,
  href: null,
  date: null,
  completed: false,
  sides,
  placeholders,
});

/** At most six seed orders and eight possible sets of Wild Card winners.
 * Only place a winner where every remaining outcome sends it. For example,
 * a No. 7 upset locks in a visit to No. 1 even with two games left. */
function divisionalSlots(
  group: string,
  wild: BracketGame[],
  published: BracketGame[],
  bye: BracketSide | null,
  orders: Map<string, number>[],
) {
  if (published.length === 2) return published;
  const [scheduled] = published;
  if (scheduled && wild.length !== 3)
    return [scheduled, open(group, 1, 1, [null, null], ["TBD", "TBD"])];
  const topSeedHosts = scheduled && scheduled.sides[1]?.id === bye?.id;
  const slots = [new Set<string>(), new Set<string>(), new Set<string>()];
  const winners = new Map<string, BracketSide>();
  const outcomes = wild.map((game) => {
    const won = winner(game);
    if (won) winners.set(won.id, won);
    return won ? [won.id] : game.sides.flatMap((side) => (side ? [side.id] : []));
  });
  for (const seeds of orders) {
    for (const a of outcomes[0])
      for (const b of outcomes[1])
        for (const c of outcomes[2]) {
          const ordered = [a, b, c].sort((x, y) => seeds.get(y)! - seeds.get(x)!);
          // A published game can resolve an otherwise ambiguous tie.
          if (scheduled) {
            const [away, home] = scheduled.sides;
            if (
              topSeedHosts
                ? ordered[0] !== away?.id
                : ordered[1] !== away?.id || ordered[2] !== home?.id
            )
              continue;
          }
          ordered.forEach((id, i) => slots[i].add(id));
        }
  }
  const [lowest, middle, highest] = slots.map((slot) =>
    slot.size === 1 ? (winners.get([...slot][0]) ?? null) : null,
  );
  const games = [
    open(group, 1, 0, [lowest, bye], ["Lowest seed", "No. 1 seed · Bye"]),
    open(group, 1, 1, [middle, highest], ["Wild Card winner", "Wild Card winner"]),
  ];
  if (bye && !lowest) games[0].label = `${group} · Wild Card bye`;
  if (scheduled) games[topSeedHosts ? 0 : 1] = scheduled;
  return games;
}

export function playoffNote(season: number) {
  return season >= 2020
    ? "Each No. 1 seed has a bye, then hosts the lowest remaining seed in its conference."
    : undefined;
}

export function nflBracket(
  games: readonly NflGame[],
  teams: readonly NflTeam[],
  live = false,
): Bracket | null {
  const rounds = nflPlayoffRounds(games);
  if (!rounds?.size) return null;
  const { byId, playoff, conferences } = field(games, teams, rounds);
  const season = playoff[0].season;
  const expected = expectedGames(season);
  const seeds = new Map<string, number>();
  if (season >= 2020) {
    for (const { orders, resting } of conferences) {
      if (resting.length === 1) seeds.set(resting[0].id, 1);
      for (const [id, seed] of orders[0] ?? []) {
        if (orders.every((order) => order.get(id) === seed)) seeds.set(id, seed);
      }
    }
  }
  const side = (id: string, score: number | null): BracketSide => {
    const team = byId.get(id);
    return {
      id,
      name: team?.name ?? id,
      short: team?.abbreviation ?? team?.name ?? id,
      logo: team?.logo ?? null,
      seed: seeds.get(id) ?? null,
      score,
    };
  };
  const entries: BracketGame[] = playoff.map((game) => {
    const round = NFL_ROUNDS.indexOf(rounds.get(game.week)!);
    const conference = round === 3 ? null : conferenceOf(game, byId);
    return {
      id: game.id,
      round,
      date: game.date,
      completed: game.completed === true,
      href: gameHref(game.id),
      label: conference,
      group: conference,
      sides: [side(game.awayTeam, game.awayScore), side(game.homeTeam, game.homeScore)],
      status: game.completed
        ? "Final"
        : game.awayScore !== null || game.homeScore !== null
          ? "In progress"
          : game.date.includes("T") && Number.isFinite(Date.parse(game.date))
            ? `${new Date(game.date).toISOString().slice(11, 16)} UTC`
            : undefined,
    };
  });
  const columns = NFL_ROUNDS.map((_, i) => entries.filter((game) => game.round === i));
  if (columns.some((column, i) => column.length > expected[i])) return null;
  const labels = [...NFL_ROUNDS];
  const firstOpen = columns.findIndex((column, i) => column.length < expected[i]);
  if (!live || season < 2020 || firstOpen === -1) {
    return buildBracket({
      rounds: labels,
      games: entries,
      expected: live && !columns[3].length ? expected : undefined,
      byes: conferences.flatMap(({ group, resting }) =>
        resting.map((team) => ({
          round: 1,
          side: side(team.id, null),
          label: group,
          group,
        })),
      ),
    });
  }

  // Keep any partially published round whole. Draw connectors only through
  // rounds with published pairings, never to an arbitrary Wild Card game.
  const known = Math.max(1, firstOpen);
  const filled: BracketGame[][] = NFL_ROUNDS.map(() => []);
  const grouped =
    conferences.length === 2 &&
    entries.every((game) => game.round === 3 || game.group) &&
    conferences.every(({ group }) =>
      columns
        .slice(0, 3)
        .every(
          (games, i) => games.filter((game) => game.group === group).length <= expected[i] / 2,
        ),
    );
  if (grouped) {
    for (const { group, resting, orders } of conferences) {
      const [wild, published, championships] = columns.map((column) =>
        column.filter((game) => game.group === group),
      );
      filled[0].push(...wild);
      for (let i = wild.length; i < 3; i++)
        filled[0].push(open(group, 0, i, [null, null], ["Wild card", "Division winner"]));
      const bye = resting[0] ? side(resting[0].id, null) : null;
      const divisional = divisionalSlots(group, wild, published, bye, orders);
      filled[1].push(...divisional);
      const winners = divisional.map(winner).sort((a, b) => (b?.seed ?? 0) - (a?.seed ?? 0));
      // The top seed hosts even when the other winner isn't known yet.
      if (winners[0]?.seed === 1) winners.reverse();
      filled[2].push(
        championships[0] ??
          open(group, 2, 0, [winners[0], winners[1]], ["Divisional winner", "Divisional winner"]),
      );
    }
    const [a, b] = filled[2];
    filled[3].push(
      columns[3][0] ??
        open(null, 3, 0, [winner(a), winner(b)], [`${a.group} champion`, `${b.group} champion`]),
    );
  } else {
    for (const [i, column] of columns.entries()) {
      filled[i].push(...column);
      for (let j = column.length; j < expected[i]; j++)
        filled[i].push(open(null, i, j, [null, null], ["TBD", "TBD"]));
    }
  }
  const bracket = buildBracket({ rounds: labels, games: filled.slice(0, known).flat(), expected })!;
  for (const [i, column] of bracket.open.entries()) column.games = filled[known + i];
  if (columns[3][0]) bracket.champion = winner(columns[3][0]);
  return bracket;
}

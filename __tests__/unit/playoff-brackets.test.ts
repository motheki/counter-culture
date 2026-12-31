// SYNTHETIC DATA ONLY. Every team, game and label here is made up.
import { describe, expect, test } from "vite-plus/test";
import {
  bracketWinner,
  buildBracket,
  type BracketGame,
  type BracketNode,
} from "../../src/lib/football/bracket";
import { nflBracket, nflByes, nflPlayoffRounds } from "../../src/components/nfl/playoffs";
import { weekName } from "../../src/components/nfl/weeks";
import {
  bowlName,
  cfbBracket,
  cfbRounds,
  cfpRound,
  fcsRound,
} from "../../src/components/college/playoffs";
import {
  cfbBracketWeeks,
  cfbGamesPlan,
  isUpcomingGame,
} from "../../src/components/college/schedule";
import type { CfbGame, CfbWeek } from "../../src/lib/cfb-types";
import type { NflGame, NflTeam } from "../../src/lib/nfl-types";

const ROUNDS = [
  { key: "one", label: "Round one" },
  { key: "two", label: "Round two" },
  { key: "three", label: "Round three" },
];
/** A bracket game the first team wins unless a score says otherwise. */
function tie(
  id: string,
  round: number,
  a: string,
  b: string,
  extra: Partial<BracketGame> & { seeds?: [number, number]; scores?: [number, number] | null } = {},
): BracketGame {
  const { seeds, scores = [21, 7], ...rest } = extra;
  const side = (team: string, index: 0 | 1) => ({
    id: team,
    name: `Team ${team}`,
    short: team.toUpperCase(),
    logo: null,
    seed: seeds?.[index] ?? null,
    score: scores?.[index] ?? null,
  });
  return {
    id,
    round,
    date: `2027-01-${String(round * 7 + Number(id.replace(/\D/g, "") || 1)).padStart(2, "0")}`,
    completed: scores !== null,
    href: `/games/${id}`,
    label: null,
    group: null,
    sides: [side(a, 0), side(b, 1)],
    ...rest,
  };
}
const ids = (nodes: BracketNode[]) => nodes.map((node) => node.game.id);

describe("a bracket from published games", () => {
  test("each game sits on the games its teams came from; a bye has none", () => {
    const bracket = buildBracket({
      rounds: ROUNDS,
      games: [
        tie("g5", 2, "a", "c"),
        tie("g4", 1, "c", "f"),
        tie("g3", 1, "a", "e"),
        tie("g2", 0, "c", "d"),
        tie("g1", 0, "a", "b"),
      ],
    })!;
    expect(bracket.rounds.map((round) => round.key)).toEqual(["one", "two", "three"]);
    expect(bracket.roots.length).toBe(1);
    const [{ node, trail }] = bracket.roots;
    expect(trail).toBe(0);
    expect(node.game.id).toBe("g5");
    expect(ids(node.feeders)).toEqual(["g3", "g4"]);
    // Teams e and f did not play in round one: one feeder each, not two.
    expect(ids(node.feeders[0].feeders)).toEqual(["g1"]);
    expect(ids(node.feeders[1].feeders)).toEqual(["g2"]);
    expect(bracket.open).toEqual([]);
    expect(bracket.champion?.id).toBe("a");
  });

  test("a finished bracket shows only the rounds that were played", () => {
    const bracket = buildBracket({
      rounds: ROUNDS,
      games: [tie("g1", 1, "a", "b"), tie("g2", 1, "c", "d"), tie("g3", 2, "a", "c")],
    })!;
    expect(bracket.rounds.map((round) => round.key)).toEqual(["two", "three"]);
  });

  test("a bracket being played keeps its later rounds as open slots", () => {
    const bracket = buildBracket({
      rounds: ROUNDS,
      games: [
        tie("g1", 0, "a", "b"),
        tie("g2", 0, "c", "d", { scores: null }),
        tie("g3", 0, "e", "f", { scores: null }),
        tie("g4", 0, "g", "h", { scores: null }),
      ],
      expected: [4, 2, 1],
    })!;
    expect(bracket.rounds.length).toBe(3);
    expect(bracket.roots.map((root) => root.trail)).toEqual([0, 0, 0, 0]);
    expect(bracket.open).toEqual([
      { round: ROUNDS[1], slots: 2 },
      { round: ROUNDS[2], slots: 1 },
    ]);
    expect(bracket.champion).toBeNull();
  });

  test("a game no later game was played from keeps its own column", () => {
    const bracket = buildBracket({
      rounds: ROUNDS,
      games: [tie("g1", 0, "a", "b"), tie("g2", 0, "c", "d"), tie("g3", 1, "a", "e")],
      expected: [2, 2, 1],
    })!;
    expect(
      bracket.roots
        .map((root) => [root.node.game.id, root.trail])
        .sort((a, b) => (a[0] < b[0] ? -1 : 1)),
    ).toEqual([
      ["g2", 1],
      ["g3", 0],
    ]);
  });

  test("seeded games of one round are ordered so the next round's pairs are neighbours", () => {
    const bracket = buildBracket({
      rounds: ROUNDS,
      games: [
        tie("g1", 0, "a", "h", { seeds: [1, 8] }),
        tie("g2", 0, "b", "g", { seeds: [2, 7] }),
        tie("g3", 0, "c", "f", { seeds: [3, 6] }),
        tie("g4", 0, "d", "e", { seeds: [4, 5] }),
      ],
      expected: [4, 2, 1],
    })!;
    expect(bracket.roots.map((root) => root.node.game.sides[0]?.seed)).toEqual([1, 4, 2, 3]);
  });

  test("regions stay together and in one order", () => {
    const bracket = buildBracket({
      rounds: ROUNDS,
      games: [
        tie("g1", 0, "a", "b", { group: "West" }),
        tie("g2", 0, "c", "d", { group: "East" }),
        tie("g3", 0, "e", "f", { group: "West" }),
        tie("g4", 0, "g", "h", { group: "East" }),
      ],
      expected: [4, 2, 1],
    })!;
    expect(bracket.roots.map((root) => root.node.game.group)).toEqual([
      "East",
      "East",
      "West",
      "West",
    ]);
  });

  /** Seeds 1 to `size`, in order, as a field. */
  const field = (size: number) =>
    Array.from({ length: size }, (_, index) => ({
      id: `s${index + 1}`,
      name: `Team s${index + 1}`,
      short: `S${index + 1}`,
      logo: null,
      seed: index + 1,
      score: null,
    }));
  const shorts = (game: BracketGame) => game.sides.map((side) => side?.short ?? null);

  test("a seeded field is drawn whole: a bye waits where its first-round game leads", () => {
    // Six teams in a bracket of eight: seeds 1 and 2 sit the first round out.
    const games = [
      tie("g1", 0, "s5", "s4", { seeds: [5, 4], scores: null }),
      tie("g2", 0, "s6", "s3", { seeds: [6, 3], scores: null }),
    ];
    const bracket = buildBracket({ rounds: ROUNDS, games, expected: [2, 2, 1], field: field(6) })!;
    expect(bracket.open).toEqual([]);
    expect(bracket.rounds).toEqual(ROUNDS);
    expect(bracket.roots.length).toBe(1);
    const final = bracket.roots[0].node;
    expect(final.game).toMatchObject({ round: 2, href: null, sides: [null, null] });
    expect(final.game.awaiting).toEqual([null, null]);
    const [top, bottom] = final.feeders;
    // Seed 1 plays the winner of 4 and 5; seed 2 the winner of 3 and 6.
    expect(shorts(top.game)).toEqual(["S1", null]);
    expect(top.game.awaiting?.[1]?.map((side) => side.short)).toEqual(["S5", "S4"]);
    expect(ids(top.feeders)).toEqual(["g1"]);
    expect(shorts(bottom.game)).toEqual(["S2", null]);
    expect(bottom.game.awaiting?.[1]?.map((side) => side.short)).toEqual(["S6", "S3"]);
    expect(ids(bottom.feeders)).toEqual(["g2"]);
    expect(bracket.champion).toBeNull();
  });

  test("a seeded bracket moves a winner on, and keeps the games that are published", () => {
    const played = buildBracket({
      rounds: ROUNDS,
      games: [
        tie("g1", 0, "s5", "s4", { seeds: [5, 4], scores: [30, 3] }),
        tie("g2", 0, "s6", "s3", { seeds: [6, 3], scores: null }),
      ],
      expected: [2, 2, 1],
      field: field(6),
    })!;
    const [top] = played.roots[0].node.feeders;
    // The winner goes on without the score it won by.
    expect(top.game.sides).toMatchObject([{ short: "S1" }, { short: "S5", score: null }]);
    expect(top.game.awaiting).toEqual([null, null]);
    const set = buildBracket({
      rounds: ROUNDS,
      games: [
        tie("g1", 0, "s5", "s4", { seeds: [5, 4], scores: [30, 3] }),
        tie("g2", 0, "s6", "s3", { seeds: [6, 3] }),
        tie("g3", 1, "s5", "s1", { seeds: [5, 1], scores: null }),
      ],
      expected: [2, 2, 1],
      field: field(6),
    })!;
    const [semifinal, other] = set.roots[0].node.feeders;
    expect(semifinal.game.id).toBe("g3");
    expect(ids(semifinal.feeders)).toEqual(["g1"]);
    expect(shorts(other.game)).toEqual(["S2", "S6"]);
  });

  test("a seeded field with no game published yet is still a bracket", () => {
    const bracket = buildBracket({
      rounds: ROUNDS,
      games: [],
      expected: [2, 2, 1],
      field: field(6),
    })!;
    const [top] = bracket.roots[0].node.feeders;
    // The lower seed is listed first, as the visiting team is on a score card.
    expect(shorts(top.feeders[0].game)).toEqual(["S5", "S4"]);
    expect(top.feeders[0].game.href).toBeNull();
  });

  test("a field that does not fit the bracket leaves the published games as they are", () => {
    const games = [tie("g1", 0, "s5", "s4", { seeds: [5, 4], scores: null })];
    const open = [
      { round: ROUNDS[1], slots: 2 },
      { round: ROUNDS[2], slots: 1 },
    ];
    for (const entrants of [
      field(4), // No first round to play: every team would have a bye.
      field(9), // More teams than the bracket holds.
      field(6).map((side) => ({ ...side, seed: side.seed + 1 })), // Not seeds 1 to 6.
    ])
      expect(
        buildBracket({ rounds: ROUNDS, games, expected: [2, 2, 1], field: entrants })!.open,
      ).toEqual(open);
    // Two published games claim the same place.
    const twice = [...games, tie("g2", 0, "s4", "s5", { seeds: [4, 5], scores: null })];
    expect(
      buildBracket({ rounds: ROUNDS, games: twice, expected: [2, 2, 1], field: field(6) })!.open,
    ).toEqual(open);
    // A finished bracket is drawn from its games alone.
    expect(buildBracket({ rounds: ROUNDS, games, field: field(6) })!.open).toEqual([]);
  });

  test("a bye whose opponent is not fixed waits in its round, beside its own group", () => {
    const bye = (id: string, group: string) => ({
      round: 1,
      side: field(1).map((side) => ({ ...side, id, short: id.toUpperCase(), seed: null }))[0],
      label: group,
      group,
    });
    const games = [
      tie("g1", 0, "a", "b", { group: "East", scores: null }),
      tie("g2", 0, "c", "d", { group: "West", scores: null }),
    ];
    const bracket = buildBracket({
      rounds: ROUNDS,
      games,
      expected: [2, 4, 1],
      byes: [bye("w", "West"), bye("e", "East")],
    })!;
    const [next, last] = bracket.open;
    expect(next.slots).toBe(4);
    expect(next.games!.map((game) => game && [game.label, shorts(game)])).toEqual([
      ["East", [null, "E"]],
      null,
      ["West", [null, "W"]],
      null,
    ]);
    expect(next.games![0]).toMatchObject({ href: null, completed: false, round: 1 });
    expect(last).toEqual({ round: ROUNDS[2], slots: 1 });
    // More byes than the round has games is not a layout: the slots stay empty.
    const crowded = buildBracket({
      rounds: ROUNDS,
      games,
      expected: [2, 1, 1],
      byes: [bye("w", "West"), bye("e", "East")],
    })!;
    expect(crowded.open[0]).toEqual({ round: ROUNDS[1], slots: 1 });
    // A bye into a round that is already published changes nothing.
    const later = buildBracket({
      rounds: ROUNDS,
      games: [...games, tie("g3", 1, "a", "e", { scores: null })],
      expected: [2, 4, 1],
      byes: [bye("e", "East")],
    })!;
    expect(later.open).toEqual([{ round: ROUNDS[2], slots: 1 }]);
  });

  test("no games is no bracket, and a game outside the rounds is ignored", () => {
    expect(buildBracket({ rounds: ROUNDS, games: [] })).toBeNull();
    expect(buildBracket({ rounds: ROUNDS, games: [tie("g1", 7, "a", "b")] })).toBeNull();
  });

  test("only a completed, scored, untied game has a winner", () => {
    expect(bracketWinner(tie("g1", 0, "a", "b"))).toBe(0);
    expect(bracketWinner(tie("g1", 0, "a", "b", { scores: [3, 10] }))).toBe(1);
    expect(bracketWinner(tie("g1", 0, "a", "b", { scores: [7, 7] }))).toBeNull();
    expect(bracketWinner(tie("g1", 0, "a", "b", { scores: null }))).toBeNull();
    expect(bracketWinner(tie("g1", 0, "a", "b", { completed: false }))).toBeNull();
  });
});

describe("NFL playoffs", () => {
  const club = (id: string, conference: string): NflTeam => ({
    id,
    name: `TEST Club ${id}`,
    abbreviation: `T${id}`,
    conference,
    division: `${conference} One`,
    logo: null,
  });
  const clubs = [
    ...["1", "2", "3", "4"].map((id) => club(id, "Test A")),
    ...["5", "6", "7", "8"].map((id) => club(id, "Test B")),
  ];
  let serial = 0;
  const game = (
    week: number,
    away: string,
    home: string,
    extra: Partial<NflGame> = {},
  ): NflGame => ({
    id: `synthetic-${++serial}`,
    season: 2026,
    week,
    seasonType: "POST",
    date: `2027-01-${String(week - 9).padStart(2, "0")}T18:00:00Z`,
    awayTeam: away,
    homeTeam: home,
    awayScore: 10,
    homeScore: 24,
    completed: true,
    ...extra,
  });
  const regular = game(18, "1", "2", { seasonType: "REG" });
  const wildCard = [game(19, "3", "2"), game(19, "7", "6")];
  const season = [
    regular,
    ...wildCard,
    game(20, "2", "1"),
    game(20, "6", "5"),
    game(21, "4", "1"),
    game(21, "8", "5"),
  ];

  test("playoff weeks are named for their rounds, counted on from the regular season", () => {
    const rounds = nflPlayoffRounds(season)!;
    expect([...rounds].map(([week, round]) => [week, round.short])).toEqual([
      [19, "WC"],
      [20, "DIV"],
      [21, "CONF"],
    ]);
    expect(weekName("POST", 19, rounds)).toBe("Wild Card");
    expect(weekName("POST", 19)).toBe("Playoffs 19");
    expect(weekName("REG", 18, rounds)).toBe("Week 18");
  });

  test("a season without playoff games has no rounds, and an older format none of these", () => {
    expect(nflPlayoffRounds([regular])?.size).toBe(0);
    expect(nflPlayoffRounds(season.map((entry) => ({ ...entry, season: 1982 })))).toBeNull();
    expect(nflPlayoffRounds([...season, game(25, "1", "5")])).toBeNull();
    expect(nflBracket([regular], clubs)).toBeNull();
  });

  test("the bracket keeps conferences apart until the last game", () => {
    const bracket = nflBracket([...season, game(22, "1", "5", { awayScore: 31 })], clubs)!;
    expect(bracket.rounds.map((round) => round.label)).toEqual([
      "Wild Card",
      "Divisional",
      "Conference Championships",
      "Super Bowl",
    ]);
    expect(bracket.champion?.name).toBe("TEST Club 1");
    const [{ node: final }] = bracket.roots;
    expect(final.game.label).toBeNull();
    expect(final.game.sides.map((side) => side?.short)).toEqual(["T1", "T5"]);
    expect(final.feeders.map((node) => node.game.label)).toEqual(["Test A", "Test B"]);
    // Club 4 reached the conference game without an earlier one; club 1 won two.
    const [divisional] = final.feeders[0].feeders;
    expect(final.feeders[0].feeders.length).toBe(1);
    expect(divisional.game.sides.map((side) => side?.short)).toEqual(["T2", "T1"]);
    expect(divisional.feeders[0].game.sides.map((side) => side?.short)).toEqual(["T3", "T2"]);
  });

  test("the season being played shows the rounds still to be set", () => {
    const live = nflBracket([regular, ...wildCard], clubs, true)!;
    expect(live.open.map(({ round, slots }) => [round.label, slots])).toEqual([
      ["Divisional", 4],
      ["Conference Championships", 2],
      ["Super Bowl", 1],
    ]);
    expect(nflBracket([regular, ...wildCard], clubs)!.open).toEqual([]);
  });

  describe("a team resting through the wild card round", () => {
    // Two conferences of four divisions; each division's clubs are 1 and 2.
    const league: NflTeam[] = ["A", "B"].flatMap((conference) =>
      ["East", "North", "South", "West"].flatMap((division) =>
        ["1", "2"].map((n) => ({
          id: `${conference}${division[0]}${n}`,
          name: `TEST ${conference} ${division} ${n}`,
          abbreviation: `${conference}${division[0]}${n}`,
          conference: `Test ${conference}`,
          division: `Test ${conference} ${division}`,
          logo: null,
        })),
      ),
    );
    // Each pair plays a full synthetic season. In each conference East wins
    // 15 games, North 14, South 13 and West 12. Wild cards win 3, 4 and 5.
    const regularSeason = league
      .filter((team) => team.id.endsWith("1"))
      .flatMap((team) =>
        Array.from({ length: 17 }, (_, week) =>
          game(week + 1, team.id.replace("1", "2"), team.id, {
            seasonType: "REG",
            awayScore: week < 15 - "ENSW".indexOf(team.id[1]) ? 10 : 31,
          }),
        ),
      );
    const scheduled = { completed: false, awayScore: null, homeScore: null };
    const wild = ["A", "B"].flatMap((c) =>
      ["N", "S", "W"].map((d) => game(19, `${c}${d}2`, `${c}${d}1`, scheduled)),
    );
    const ids = (game: BracketGame | null) => game?.sides.map((side) => side?.id);
    const divisional = (...games: NflGame[]) =>
      nflBracket([...regularSeason, ...games], league, true)!.open[0].games!;

    test("six Wild Card games carry both sides' seeds and leave each No. 1 a bye", () => {
      const games = [...regularSeason, ...wild];
      expect(nflByes(games, league).map((team) => team.id)).toEqual(["AE1", "BE1"]);
      const live = nflBracket(games, league, true)!;
      expect(live.roots.map(({ node }) => node.game.sides.map((side) => side?.seed))).toEqual([
        [7, 2],
        [6, 3],
        [5, 4],
        [7, 2],
        [6, 3],
        [5, 4],
      ]);
      expect(live.open[0].games!.map(ids)).toEqual([
        [undefined, "AE1"],
        [undefined, undefined],
        [undefined, "BE1"],
        [undefined, undefined],
      ]);
      expect(live.open[0].games![0]?.sides[1]?.seed).toBe(1);
      expect(nflBracket(games, league)!.open).toEqual([]);
    });

    test("a partial listing reserves the other slots and keeps the other conference's bye", () => {
      const games = [...regularSeason, ...wild.slice(1)];
      expect(nflByes(games, league).map((team) => team.id)).toEqual(["BE1"]);
      const live = nflBracket(games, league, true)!;
      expect(live.roots.map(({ node }) => node.game.group)).toEqual([
        "Test A",
        "Test A",
        "Test A",
        "Test B",
        "Test B",
        "Test B",
      ]);
      expect(live.roots.filter(({ node }) => node.game.href)).toHaveLength(5);
      expect(live.roots[2].node.game.href).toBeNull();
      expect(live.open[0].games![0]?.sides[1]).toBeNull();
    });

    test("ties, incomplete records and missing conferences do not invent byes or seeds", () => {
      const tied = regularSeason.map((entry) =>
        ["AE1", "AN1", "AS1"].includes(entry.homeTeam)
          ? { ...entry, awayScore: entry.homeScore }
          : entry,
      );
      const games = [...tied, ...wild];
      expect(nflByes(games, league).map((team) => team.id)).toEqual(["BE1"]);
      const live = nflBracket(games, league, true)!;
      expect(live.roots[0].node.game.sides[1]?.seed).toBeNull();
      expect(live.roots[2].node.game.sides[1]?.seed).toBe(2);
      expect(nflByes([...regularSeason.slice(1), ...wild], league).map((t) => t.id)).toEqual([
        "BE1",
      ]);
      expect(
        nflByes(
          games.map((entry) => ({ ...entry, season: 2001 })),
          league,
        ),
      ).toEqual([]);
      expect(nflByes(regularSeason, league)).toEqual([]);
      const unknown = nflBracket(wild.slice(0, 1), [], true)!;
      expect(unknown.roots.filter(({ node }) => node.game.href)).toHaveLength(1);
      expect(unknown.roots.every(({ node }) => node.game.group === null)).toBe(true);
    });

    const finished = (game: NflGame, upset = false) => ({
      ...game,
      completed: true,
      awayScore: upset ? 31 : 10,
      homeScore: 20,
    });
    test("a No. 7 upset settles its slot before the rest of the conference, a lead never does", () => {
      const [upset, ...remaining] = wild;
      const [one, two] = divisional(finished(upset, true), ...remaining);
      expect(ids(one)).toEqual(["AN2", "AE1"]);
      expect(one?.sides[0]?.score).toBeNull();
      expect(one?.href).toBeNull();
      expect(ids(two)).toEqual([undefined, undefined]);
      for (const incomplete of [
        { ...finished(upset, true), completed: false },
        { ...finished(upset, true), homeScore: null },
        { ...finished(upset, true), awayScore: 20 },
      ])
        expect(ids(divisional(incomplete, ...remaining)[0])).toEqual([undefined, "AE1"]);
    });

    test("each of the eight possible Wild Card outcomes reseeds within the conference", () => {
      for (let mask = 0; mask < 8; mask++) {
        const complete = wild.slice(0, 3).map((g, i) => finished(g, Boolean(mask & (1 << i))));
        const winners = complete
          .map((g, i) => ({
            id: g.awayScore > g.homeScore ? g.awayTeam : g.homeTeam,
            seed: g.awayScore > g.homeScore ? 7 - i : i + 2,
          }))
          .sort((a, b) => b.seed - a.seed);
        const round = divisional(...wild.slice(3), ...complete.reverse());
        expect(round.map(ids)).toEqual([
          [winners[0].id, "AE1"],
          [winners[1].id, winners[2].id],
          [undefined, "BE1"],
          [undefined, undefined],
        ]);
      }
    });

    test("a single published divisional matchup replaces just its slot", () => {
      const published = game(20, "AN2", "AE1", scheduled);
      const [one, two, three] = divisional(published, finished(wild[0], true), ...wild.slice(1));
      expect(one?.href).toBe(`/nfl/games/${published.id}`);
      expect(two?.href).toBeNull();
      expect(ids(three)).toEqual([undefined, "BE1"]);
      // A published bye is enough even when the regular schedule is unavailable.
      expect(nflByes([...wild, published], league).map((t) => t.id)).toEqual(["AE1"]);
    });

    test("one published game resolves a tied field without inventing seeds", () => {
      // No regular-season records. Three visiting winners have no known seed,
      // but the second matchup leaves exactly one visitor to play the bye team.
      const host = game(20, "AW2", "AN2", scheduled);
      const games = [...wild.map((g) => finished(g, true)), host];
      const [first, second] = nflBracket(games, league, true)!.open[0].games!;
      expect(ids(first)).toEqual(["AS2", undefined]);
      expect(first?.sides[0]?.seed).toBeNull();
      expect(second?.href).toBe(`/nfl/games/${host.id}`);
    });

    test("the two conference winners enter the Super Bowl without carrying scores forward", () => {
      const completed = wild.map((game) => finished(game));
      const division = ["A", "B"].flatMap((c) => [
        game(20, `${c}W1`, `${c}E1`),
        game(20, `${c}S1`, `${c}N1`),
      ]);
      const games = [...regularSeason, ...completed, ...division];
      const conference = nflBracket(games, league, true)!.open[0];
      expect(conference.games!.map(ids)).toEqual([
        ["AN1", "AE1"],
        ["BN1", "BE1"],
      ]);
      const afc = game(21, "AN1", "AE1", { awayScore: 35 });
      const nfc = game(21, "BN1", "BE1");
      const partial = nflBracket([...games, afc], league, true)!;
      expect(partial.open[0].games!.map(ids)).toEqual([
        ["AN1", "AE1"],
        ["BN1", "BE1"],
      ]);
      expect(ids(partial.open[1].games![0])).toEqual(["AN1", undefined]);
      const live = nflBracket([...games, afc, nfc], league, true)!;
      expect(ids(live.open[0].games![0])).toEqual(["AN1", "BE1"]);
      expect(live.open[0].games![0]?.sides.map((side) => side?.score)).toEqual([null, null]);
      const final = game(22, "BE1", "AN1", scheduled);
      const scheduledFinal = nflBracket([...games, afc, nfc, final], league, true)!;
      expect(scheduledFinal.champion).toBeNull();
      expect(ids(scheduledFinal.roots[0].node.game)).toEqual(["BE1", "AN1"]);
      expect(
        nflBracket([...games, afc, nfc, finished(final, true)], league, true)?.champion?.id,
      ).toBe("BE1");
    });
  });

  test("modern rounds keep their names when the first published game is late", () => {
    expect(nflPlayoffRounds([game(20, "1", "2")])?.get(20)?.short).toBe("DIV");
    expect(nflPlayoffRounds([game(22, "1", "5")])?.get(22)?.short).toBe("SB");
    expect(nflPlayoffRounds([game(18, "1", "2", { season: 2020 })])?.get(18)?.short).toBe("WC");
    expect(nflPlayoffRounds([regular, game(19, "1", "2", { season: 2025 })])).toBeNull();
  });

  test("a later listing does not displace unfilled slots or create a champion", () => {
    const final = game(22, "1", "5", { completed: false, awayScore: null, homeScore: null });
    const live = nflBracket([...wildCard, final], clubs, true)!;
    expect(live.roots).toHaveLength(6);
    expect(live.open.map((column) => column.slots)).toEqual([4, 2, 1]);
    expect(live.open[2].games![0]?.href).toBe(`/nfl/games/${final.id}`);
    expect(live.champion).toBeNull();
  });

  test("two games in the last round are not one bracket", () => {
    expect(nflBracket([...season, game(22, "1", "5"), game(22, "2", "6")], clubs)).toBeNull();
  });
});

describe("college playoffs", () => {
  let serial = 0;
  const side = (
    teamId: string,
    points: number | null,
    extra: Partial<CfbGame["home"]> = {},
  ): CfbGame["home"] => ({
    teamId,
    name: `Synthetic ${teamId}`,
    abbreviation: `S${teamId}`,
    logo: null,
    color: null,
    subdivision: "fbs",
    conference: "Test Conference",
    rank: null,
    points,
    linked: true,
    ...extra,
  });
  const game = (
    notes: string | null,
    away: CfbGame["away"],
    home: CfbGame["home"],
    extra: Partial<CfbGame> = {},
  ): CfbGame => ({
    gameId: `synthetic-${++serial}`,
    week: 1,
    seasonType: "postseason",
    date: `2026-12-${String(10 + serial).padStart(2, "0")}T20:00:00Z`,
    completed: home.points !== null,
    neutral: true,
    conferenceGame: false,
    venue: null,
    notes,
    home,
    away,
    boxScore: false,
    ...extra,
  });
  const seeded = (seed: number, points: number | null) =>
    side(String(seed), points, { rank: seed });

  test("a playoff game is known by its label; other bowls are not playoff games", () => {
    expect(cfpRound("College Football Playoff First Round Game")).toBe("first");
    expect(
      cfpRound("College Football Playoff Quarterfinal at the Example Bowl Presented by Sponsor"),
    ).toBe("quarterfinal");
    expect(cfpRound("CFP Semifinal at the Example Bowl")).toBe("semifinal");
    expect(cfpRound("EXAMPLE BOWL GAME PRES. BY SPONSOR - SEMIFINAL")).toBe("semifinal");
    expect(cfpRound("College Football Playoff National Championship Presented by Sponsor")).toBe(
      "final",
    );
    expect(cfpRound("Example Bowl")).toBeNull();
    expect(cfpRound(null)).toBeNull();
    expect(fcsRound("FCS Championship - First Round")).toBe("first");
    expect(fcsRound("FCS Championship - Second Round")).toBe("second");
    expect(fcsRound("FCS Championship - Quarterfinals")).toBe("quarterfinal");
    expect(fcsRound("FCS Championship - Semifinals")).toBe("semifinal");
    expect(fcsRound("FCS Championship")).toBe("final");
    expect(fcsRound("Example Bowl")).toBeNull();
  });

  test("a card is captioned with the bowl, without its sponsor", () => {
    expect(
      bowlName("College Football Playoff Quarterfinal at the Example Bowl Presented by Sponsor"),
    ).toBe("Example Bowl");
    expect(bowlName("EXAMPLE BOWL GAME PRES. BY SPONSOR - SEMIFINAL")).toBe("EXAMPLE BOWL");
    expect(bowlName("College Football Playoff First Round Game")).toBeNull();
    expect(bowlName(null)).toBeNull();
  });

  test("the twelve-team playoff: byes, seeds and the champion", () => {
    const first = "College Football Playoff First Round Game";
    const quarter =
      "College Football Playoff Quarterfinal at the Example Bowl Presented by Sponsor";
    const games = [
      game("Example Bowl", side("90", 3), side("91", 10)),
      ...[
        [12, 5],
        [11, 6],
        [10, 7],
        [9, 8],
      ].map(([away, home]) => game(first, seeded(away, 7), seeded(home, 28))),
      ...[
        [8, 1],
        [7, 2],
        [6, 3],
        [5, 4],
      ].map(([away, home]) => game(quarter, seeded(away, 14), seeded(home, 21))),
      game("CFP Semifinal at the Example Bowl", seeded(4, 17), seeded(1, 20)),
      game("CFP Semifinal at the Other Bowl", seeded(3, 17), seeded(2, 20)),
      game(
        "College Football Playoff National Championship Presented by Sponsor",
        seeded(2, 24),
        seeded(1, 27),
      ),
    ];
    const bracket = cfbBracket(games, "fbs", 2026)!;
    expect(bracket.rounds.map((round) => round.label)).toEqual([
      "First round",
      "Quarterfinals",
      "Semifinals",
      "Championship",
    ]);
    expect(bracket.champion?.name).toBe("Synthetic 1");
    const [{ node: final }] = bracket.roots;
    expect(final.feeders.length).toBe(2);
    const quarterfinal = final.feeders
      .flatMap((semifinal) => semifinal.feeders)
      .find((node) => node.game.sides.some((entry) => entry?.seed === 1))!;
    expect(quarterfinal.game.label).toBe("Example Bowl");
    // The top seed had a bye: only its opponent came from a first-round game.
    expect(quarterfinal.feeders.length).toBe(1);
    expect(quarterfinal.feeders[0].game.sides.map((entry) => entry?.seed)).toEqual([9, 8]);
    // Rounds index the list the bracket was built with.
    expect(cfbRounds("fbs")[quarterfinal.game.round].key).toBe("quarterfinal");
  });

  test("the playoff being played: every seed with a bye waits for its first-round winner", () => {
    const first = "College Football Playoff First Round Game";
    const seeds = Array.from({ length: 12 }, (_, index) => ({
      seed: index + 1,
      teamId: `t${index + 1}`,
      name: `Synthetic t${index + 1}`,
      abbreviation: `ST${index + 1}`,
      logo: null,
    }));
    // Published without rankings, as the first round is when the field is set.
    const games = [
      [12, 5],
      [11, 6],
      [10, 7],
      [9, 8],
    ].map(([away, home]) => game(first, side(`t${away}`, null), side(`t${home}`, null)));
    const bracket = cfbBracket(games, "fbs", 2026, true, seeds)!;
    expect(bracket.open).toEqual([]);
    expect(bracket.rounds.length).toBe(4);
    const [{ node: final }] = bracket.roots;
    const quarterfinals = final.feeders.flatMap((semifinal) => semifinal.feeders);
    expect(
      quarterfinals.map(({ game: quarterfinal, feeders }) => [
        quarterfinal.sides.map((entry) => entry?.seed ?? null),
        quarterfinal.awaiting?.[1]?.map((entry) => entry.seed),
        feeders.map((feeder) => feeder.game.sides.map((entry) => entry?.seed)),
      ]),
    ).toEqual([
      [[1, null], [9, 8], [[9, 8]]],
      [[4, null], [12, 5], [[12, 5]]],
      [[2, null], [10, 7], [[10, 7]]],
      [[3, null], [11, 6], [[11, 6]]],
    ]);
    // The waiting team is drawn with its own name and logo.
    expect(quarterfinals[2].game.sides[0]).toMatchObject({ name: "Synthetic t2", short: "ST2" });
    expect(quarterfinals[2].feeders[0].game.href).toContain("synthetic-");
    // Without the seedings the first round stands alone, as before.
    const unseeded = cfbBracket(games, "fbs", 2026, true)!;
    expect(unseeded.roots.length).toBe(4);
    expect(unseeded.open.map(({ slots }) => slots)).toEqual([4, 2, 1]);
    // The seedings are the FBS playoff's: the FCS bracket never reads them.
    expect(cfbBracket(games, "fcs", 2026, true, seeds)).toBeNull();
  });

  test("when only the title game is labelled, each finalist's bowl before it is its semifinal", () => {
    const games = [
      game("Example Bowl", seeded(4, 17), seeded(1, 37), { date: "2026-12-31T20:00:00Z" }),
      game("Other Bowl", seeded(3, 0), seeded(2, 38), { date: "2026-12-31T23:00:00Z" }),
      game("Third Bowl", side("90", 3), side("91", 10), { date: "2026-12-30T20:00:00Z" }),
      game(
        "College Football Playoff National Championship Presented by Sponsor",
        seeded(2, 45),
        seeded(1, 40),
        { date: "2027-01-11T20:00:00Z" },
      ),
    ];
    const bracket = cfbBracket(games, "fbs", 2026)!;
    expect(bracket.rounds.map((round) => round.label)).toEqual(["Semifinals", "Championship"]);
    expect(bracket.roots[0].node.feeders.length).toBe(2);
    expect(bracket.champion?.name).toBe("Synthetic 2");
  });

  test("there is no playoff bracket before the playoff, or from half of a past one", () => {
    const final = game(
      "College Football Playoff National Championship Presented by Sponsor",
      seeded(2, 24),
      seeded(1, 27),
    );
    expect(cfbBracket([final], "fbs", 2013)).toBeNull();
    const semifinal = game("CFP Semifinal at the Example Bowl", seeded(4, 17), seeded(1, 20));
    expect(cfbBracket([semifinal], "fbs", 2025)).toBeNull();
    expect(cfbBracket([semifinal], "fbs", 2025, true)?.open.map((entry) => entry.slots)).toEqual([
      1,
    ]);
  });

  test("the FCS Championship being played: its own teams only, later rounds open", () => {
    const fcs = (id: string, points: number | null) => side(id, points, { subdivision: "fcs" });
    const games = [
      game("FCS Championship - First Round", fcs("1", 10), fcs("2", 20), {
        seasonType: "regular",
      }),
      game("FCS Championship - First Round", fcs("3", null), fcs("4", null), {
        seasonType: "regular",
      }),
      // An FBS opponent or a missing label keeps a game out of the bracket.
      game("FCS Championship - First Round", fcs("5", 3), side("6", 30)),
      game(null, fcs("7", 3), fcs("8", 30)),
    ];
    const bracket = cfbBracket(games, "fcs", 2026, true)!;
    expect(bracket.roots.length).toBe(2);
    expect(bracket.roots[0].node.game.sides[0]?.seed).toBeNull();
    expect(bracket.open.map(({ round, slots }) => [round.label, slots])).toEqual([
      ["Second round", 8],
      ["Quarterfinals", 4],
      ["Semifinals", 2],
      ["Championship", 1],
    ]);
    expect(cfbBracket(games, "fcs", 2026)).toBeNull();
  });

  const week = (
    seasonType: CfbWeek["seasonType"],
    number: number,
    games: number,
    completed: number,
    start: string,
    end: string,
  ): CfbWeek => ({ seasonType, week: number, games, completed, start, end });
  const weeks = [
    week("regular", 11, 4, 0, "2026-11-10T17:00:00Z", "2026-11-14T17:00:00Z"),
    week("regular", 12, 4, 4, "2026-11-17T17:00:00Z", "2026-11-21T17:00:00Z"),
    week("regular", 13, 4, 2, "2026-11-24T17:00:00Z", "2026-11-28T23:00:00Z"),
    week("regular", 14, 2, 0, "2026-12-05T17:00:00Z", "2026-12-05T23:00:00Z"),
    week("postseason", 1, 6, 0, "2026-12-19T17:00:00Z", "2027-01-18T23:00:00Z"),
  ];
  const names = (list: readonly CfbWeek[]) =>
    list.map((entry) => `${entry.seasonType} ${entry.week}`);

  test("a week being played is offered under both results and upcoming", () => {
    const plan = cfbGamesPlan(weeks, "2026-11-28");
    expect(names(plan.resultWeeks)).toEqual(["regular 11", "regular 12", "regular 13"]);
    expect(names(plan.upcomingWeeks)).toEqual(["regular 13", "regular 14", "postseason 1"]);
    expect(names([plan.results!, plan.upcoming!])).toEqual(["regular 13", "regular 13"]);
    // A past week with no result is still a results week, never the default.
    expect(names([cfbGamesPlan(weeks.slice(0, 1), "2026-11-28").results!])).toEqual(["regular 11"]);
  });

  test("the address picks each section's week; a future ?week= is the upcoming one", () => {
    const future = { seasonType: "regular" as const, week: 14 };
    const linked = cfbGamesPlan(weeks, "2026-11-28", { week: future });
    expect(names([linked.results!, linked.upcoming!])).toEqual(["regular 13", "regular 14"]);
    const both = cfbGamesPlan(weeks, "2026-11-28", {
      week: { seasonType: "regular", week: 12 },
      upcoming: { seasonType: "postseason", week: 1 },
    });
    expect(names([both.results!, both.upcoming!])).toEqual(["regular 12", "postseason 1"]);
    const done = cfbGamesPlan(weeks.slice(0, 2), "2027-02-01");
    expect(done.upcoming).toBeNull();
    expect(done.upcomingWeeks).toEqual([]);
  });

  test("a game is upcoming until it is played, scored or past", () => {
    const fixture = {
      completed: false,
      date: "2026-12-05T17:00:00Z",
      home: { points: null },
      away: { points: null },
    };
    expect(isUpcomingGame(fixture, "2026-12-05")).toBe(true);
    expect(isUpcomingGame(fixture, "2026-12-06")).toBe(false);
    expect(isUpcomingGame({ ...fixture, date: null }, "2026-12-06")).toBe(true);
    expect(isUpcomingGame({ ...fixture, completed: true }, "2026-12-01")).toBe(false);
    expect(isUpcomingGame({ ...fixture, home: { points: 0 } }, "2026-12-01")).toBe(false);
  });

  test("the weeks read for a bracket are the ones that can hold its games", () => {
    expect(names(cfbBracketWeeks(weeks, "fbs", 2026))).toEqual(["postseason 1"]);
    expect(cfbBracketWeeks(weeks, "fbs", 2013)).toEqual([]);
    expect(names(cfbBracketWeeks(weeks, "fcs", 2026))).toEqual([
      "regular 13",
      "regular 14",
      "postseason 1",
    ]);
  });
});

import { expect, test } from "vite-plus/test";
import { cfbFixture, schedule } from "../../fixtures/cfb-season";
import { modelSeason } from "../../../convex/cfb/model";
import { completeGame, completeOverview, completeSchedule } from "../../../convex/cfb/results";
import type { FinalScore } from "../../../convex/cfb/scoreboard";

type Row = Record<string, unknown>;
const season = (change: (row: Row) => Row = (row) => row) =>
  modelSeason(cfbFixture({ schedule: schedule.map(change) }));
const result = (id: string, home: number, away: number) => (row: Row) =>
  row.game_id === id ? { ...row, completed: true, home_points: home, away_points: away } : row;
/** The stored season after `final`, as the scores check leaves it. */
function amended(final: FinalScore) {
  const stored = season();
  const before = stored.games.find((game) => game.gameId === final.gameId)!;
  const after = completeGame(before, final)!;
  const teams = stored.teams
    .filter((team) => [after.home.teamId, after.away.teamId].includes(team.teamId))
    .map((team) => completeSchedule(team, after));
  return {
    stored,
    game: after,
    teams,
    overview: completeOverview(stored.overview, [{ before, after }], teams),
  };
}
// Gamma (home) against Beta, unplayed in the fixture.
const final: FinalScore = {
  gameId: "1009",
  homeId: "3",
  awayId: "2",
  homePoints: 31,
  awayPoints: 3,
};

test("a result written in place is the result a refresh models", () => {
  const { stored, game, teams, overview } = amended(final);
  const rebuilt = season(result("1009", 31, 3));
  expect(game).toEqual(rebuilt.games.find((entry) => entry.gameId === "1009"));
  expect(teams.map((team) => team.teamId)).toEqual(["2", "3"]);
  for (const team of teams)
    expect(team).toEqual(rebuilt.teams.find((entry) => entry.teamId === team.teamId));
  expect(overview).toEqual(rebuilt.overview);
  // It moved: the week has one more finished game and the standings a new order.
  expect(overview).not.toEqual(stored.overview);
  expect(teams[1].overall).toEqual({ wins: 1, losses: 2, ties: 0 });
  // The stored documents are not written through.
  expect(stored.games.find((entry) => entry.gameId === "1009")!.completed).toBe(false);
  expect(stored).toEqual(season());
});

test("the scoreboard may name the teams in either order", () => {
  const swapped = { ...final, homeId: "2", awayId: "3", homePoints: 3, awayPoints: 31 };
  expect(amended(swapped).game).toEqual(amended(final).game);
});

test("a game marked finished without a score takes one, and its week counts it once", () => {
  // Foxtrot (home) against Echo: finished upstream, score unknown.
  const { game, teams, overview } = amended({
    gameId: "1010",
    homeId: "6",
    awayId: "5",
    homePoints: 14,
    awayPoints: 7,
  });
  const rebuilt = season(result("1010", 14, 7));
  expect(game).toEqual(rebuilt.games.find((entry) => entry.gameId === "1010"));
  for (const team of teams)
    expect(team).toEqual(rebuilt.teams.find((entry) => entry.teamId === team.teamId));
  expect(overview).toEqual(rebuilt.overview);
});

test("a game that has a result, or other teams, is left to the refresh", () => {
  const { games } = season();
  const played = games.find((game) => game.gameId === "1001")!;
  expect(completeGame(played, { ...final, gameId: "1001", homeId: "1", awayId: "2" })).toBeNull();
  const unplayed = games.find((game) => game.gameId === "1009")!;
  expect(completeGame(unplayed, { ...final, awayId: "4" })).toBeNull();
  expect(completeGame(unplayed, { ...final, awayId: "3" })).toBeNull();
});

test("a team keeps its documents when the game is not on its schedule", () => {
  const { stored, game } = amended(final);
  const alpha = stored.teams.find((team) => team.teamId === "1")!;
  expect(completeSchedule(alpha, game)).toEqual(alpha);
  expect(completeOverview(stored.overview, [], [])).toEqual(stored.overview);
});

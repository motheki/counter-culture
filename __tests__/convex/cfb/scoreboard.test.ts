import { expect, test } from "vite-plus/test";
import {
  finalsKey,
  overlayFinals,
  scoreboardFinals,
  scoreDays,
  type FinalScore,
} from "../../../convex/cfb/scoreboard";

const event = (
  id: string,
  home: [string, string | number],
  away: [string, string | number],
  status = { name: "STATUS_FINAL", completed: true },
) => ({
  id,
  status: { type: status },
  competitions: [
    {
      competitors: [
        { homeAway: "home", team: { id: home[0] }, score: home[1] },
        { homeAway: "away", team: { id: away[0] }, score: away[1] },
      ],
    },
  ],
});
const final: FinalScore = {
  gameId: "401",
  homeId: "61",
  awayId: "59",
  homePoints: 31,
  awayPoints: 17,
};
const row = (overrides: Record<string, unknown> = {}) => ({
  game_id: "401",
  home_id: "61",
  away_id: "59",
  completed: false,
  home_points: null,
  away_points: null,
  ...overrides,
});

test("the scoreboard's days are US Eastern, newest first", () => {
  // Saturday 9:50pm Eastern is already Sunday in UTC.
  expect(scoreDays(new Date("2026-12-13T02:50:00Z"), 2)).toEqual(["20261212", "20261211"]);
  // 1:50am Eastern on Sunday: Saturday's late games are on the day before.
  expect(scoreDays(new Date("2026-12-13T06:50:00Z"), 2)).toEqual(["20261213", "20261212"]);
  // Summer time, and a month boundary.
  expect(scoreDays(new Date("2026-10-01T03:50:00Z"), 3)).toEqual([
    "20260930",
    "20260929",
    "20260928",
  ]);
  expect(scoreDays(new Date("2027-01-01T12:00:00Z"), 2)).toEqual(["20270101", "20261231"]);
});

test("only a finished game with a score for each side is a final", () => {
  const payload = {
    events: [
      event("401", ["61", "31"], ["59", "17"]),
      event("402", ["2", "14"], ["8", "10"], { name: "STATUS_IN_PROGRESS", completed: false }),
      event("403", ["2", "0"], ["8", "0"], { name: "STATUS_SCHEDULED", completed: false }),
      // A result ESPN does not hold is stored as a scoreless final.
      event("404", ["2", "0"], ["8", "0"]),
      event("405", ["2", "21"], ["8", "20"], { name: "STATUS_CANCELED", completed: true }),
      event("406", ["2", ""], ["8", "20"]),
      { ...event("407", ["2", "21"], ["8", "20"]), competitions: [] },
      { id: "408", status: { type: { name: "STATUS_FINAL", completed: true } } },
      event("not-an-id", ["2", "21"], ["8", "20"]),
      event("409", ["TBD", "21"], ["8", "20"]),
      event("410", ["5", 3], ["6", 0]),
    ],
  };
  expect(scoreboardFinals(payload)).toEqual([
    final,
    { gameId: "410", homeId: "5", awayId: "6", homePoints: 3, awayPoints: 0 },
  ]);
  for (const nothing of [null, undefined, "page", {}, { events: "none" }])
    expect(scoreboardFinals(nothing)).toEqual([]);
});

test("the key of a set of finals follows their scores, not their order", () => {
  const other = { ...final, gameId: "402" };
  expect(finalsKey([final, other])).toBe(finalsKey([other, final, final]));
  expect(finalsKey([{ ...final, homePoints: 32 }])).not.toBe(finalsKey([final]));
  expect(finalsKey([])).toBe("");
});

test("a final completes the row the file lists as unplayed, and only that", () => {
  const schedule = [
    row(),
    // The file already holds this result: it is never replaced.
    row({ game_id: "402", completed: true, home_points: 7, away_points: 3 }),
    row({ game_id: "403" }),
    // Ids arrive as numbers or bigints from some files.
    row({ game_id: 404n, home_id: 59, away_id: 61 }),
    // Completed in the file but without its points.
    row({ game_id: "405", completed: true }),
    // A final that names other teams is another game's.
    row({ game_id: "406", away_id: "99" }),
  ];
  const before = structuredClone(schedule.map((r) => ({ ...r, game_id: String(r.game_id) })));
  const result = overlayFinals(schedule, [
    final,
    { ...final, gameId: "402" },
    // Listed with the sides the other way round: points follow the team.
    { ...final, gameId: "404" },
    { ...final, gameId: "405" },
    { ...final, gameId: "406" },
    { ...final, gameId: "999" },
  ]);
  expect(result.completed).toBe(3);
  expect(result.schedule[0]).toEqual(row({ completed: true, home_points: 31, away_points: 17 }));
  expect(result.schedule[1]).toBe(schedule[1]);
  expect(result.schedule[2]).toBe(schedule[2]);
  expect(result.schedule[3]).toMatchObject({ completed: true, home_points: 17, away_points: 31 });
  expect(result.schedule[4]).toMatchObject({ completed: true, home_points: 31, away_points: 17 });
  expect(result.schedule[5]).toBe(schedule[5]);
  expect(schedule.map((r) => ({ ...r, game_id: String(r.game_id) }))).toEqual(before);
});

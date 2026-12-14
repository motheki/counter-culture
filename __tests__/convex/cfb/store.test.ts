import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { convexTest } from "convex-test";
import { convexModules } from "../modules";
import schema from "../../../convex/schema";
import { api, internal } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { cfbFixture, rankingsPage, schedule } from "../../fixtures/cfb-season";
import {
  aggregatePlayerBox,
  modelPoll,
  modelSeason,
  type SeasonModel,
} from "../../../convex/cfb/model";
import { measure, publishModel, PLAYER_BATCH, TEAM_BATCH } from "../../../convex/cfb/publish";
import { AMENDED, LEASE_MS } from "../../../convex/cfb/store";

// Node-only acquisition is never loaded by these tests.
const modules = convexModules(["cfb/acquire.ts", "cfb/ingest.ts"]);
const makeTest = () => convexTest(schema, modules);
type Test = ReturnType<typeof makeTest>;
type Ctx = Parameters<typeof publishModel>[0];
type Mutate = (reference: unknown, args: { docs?: unknown[] }) => Promise<unknown>;
const mutate = (t: Test) => t.mutation as unknown as Mutate;
/** An action context backed by the test deployment, optionally intercepted. */
const ctx = (t: Test, intercept?: (run: Mutate) => Mutate): Ctx => ({
  runMutation: (intercept ? intercept(mutate(t)) : mutate(t)) as unknown as Ctx["runMutation"],
});
const season = (overrides: Parameters<typeof cfbFixture>[0] = {}) =>
  modelSeason(cfbFixture({ poll: modelPoll(rankingsPage), ...overrides }));
/** The same season after one more result: Gamma beats Beta. */
const updated = () =>
  season({
    schedule: schedule.map((row) =>
      row.game_id === "1009" ? { ...row, completed: true, home_points: 31, away_points: 3 } : row,
    ),
  });
const tables = [
  "cfbTeams",
  "cfbPlayers",
  "cfbGames",
  "cfbGameBoxes",
  "cfbOverviews",
  "cfbLeaders",
  "cfbGenerations",
] as const;
const counts = (t: Test) =>
  t.run(async (db) =>
    Object.fromEntries(
      await Promise.all(
        tables.map(async (table) => [table, (await db.db.query(table).collect()).length] as const),
      ),
    ),
  );
const drain = async (t: Test) => {
  await t.finishAllScheduledFunctions(vi.runAllTimers);
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-20T12:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("publication", () => {
  test("a dry run measures the season and writes nothing", async () => {
    const t = makeTest();
    const model = season();
    const plan = await publishModel(ctx(t), model, true);
    expect(plan).toMatchObject({
      outcome: "planned",
      generation: null,
      teams: 6,
      players: model.players.length,
      games: model.games.length,
      boxes: model.boxes.length,
      documents: 6 + model.players.length + model.games.length + model.boxes.length + 2,
      poll: "AP Top 25 · Final Rankings",
      fbsGames: 7,
    });
    expect(plan.bytes).toBeGreaterThan(1000);
    expect(plan.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(await counts(t)).toEqual({
      cfbTeams: 0,
      cfbPlayers: 0,
      cfbGames: 0,
      cfbGameBoxes: 0,
      cfbOverviews: 0,
      cfbLeaders: 0,
      cfbGenerations: 0,
    });
    expect(await t.query(api.cfb.seasons, {})).toEqual([]);
  });

  test("the fingerprint tracks modeled content, not the run", async () => {
    expect((await measure(season())).fingerprint).toBe((await measure(season())).fingerprint);
    expect((await measure(updated())).fingerprint).not.toBe((await measure(season())).fingerprint);
  });

  test("an unchanged refresh is a no-op that only records the check", async () => {
    const t = makeTest();
    const first = await publishModel(ctx(t), season(), false);
    expect(first.outcome).toBe("published");
    const before = await counts(t);
    const published = (await t.query(api.cfb.overview, {}))!.retrievedAt;
    vi.setSystemTime(new Date("2026-01-21T12:00:00Z"));
    const second = await publishModel(ctx(t), season(), false);
    expect(second).toMatchObject({
      outcome: "noop",
      generation: first.generation,
    });
    expect(await counts(t)).toEqual(before);
    // The check time moves forward a day; the data did not change.
    const checked = (await t.query(api.cfb.overview, {}))!.retrievedAt;
    expect(Math.abs(checked - (published + 86_400_000))).toBeLessThan(1000);
  });

  test("a changed season flips to the new generation and the old one is deleted", async () => {
    const t = makeTest();
    const first = await publishModel(ctx(t), season(), false);
    const model = updated();
    const second = await publishModel(ctx(t), model, false);
    expect(second.outcome).toBe("published");
    expect(second.generation).not.toBe(first.generation);
    // Readers see the new season immediately, before cleanup has run.
    const gamma = await t.query(api.cfb.team, { id: "3" });
    expect(gamma!.team.overall).toEqual({ wins: 1, losses: 2, ties: 0 });
    expect((await counts(t)).cfbGenerations).toBe(2);
    await drain(t);
    expect(await counts(t)).toEqual({
      cfbTeams: 6,
      cfbPlayers: model.players.length,
      cfbGames: model.games.length,
      cfbGameBoxes: model.boxes.length,
      cfbOverviews: 1,
      cfbLeaders: 1,
      cfbGenerations: 1,
    });
    const status = await t.query(internal.cfb.store.status, { season: 2025 });
    expect(status.active).toMatchObject({
      generation: second.generation,
      state: "active",
      teams: 6,
    });
    expect(status.writing).toEqual([]);
  });

  test("a refresh that fails mid-write never becomes visible and is cleaned up", async () => {
    const t = makeTest();
    await publishModel(ctx(t), season(), false);
    const before = await t.query(api.cfb.team, { id: "3" });
    let calls = 0;
    const failing = ctx(t, (run) => async (reference, args) => {
      // begin, one team batch, then the player batch fails.
      if (++calls === 3) {
        // The half-written generation exists, yet readers still see the old season.
        expect((await counts(t)).cfbTeams).toBe(12);
        expect(await t.query(api.cfb.team, { id: "3" })).toEqual(before);
        throw new Error("write failed");
      }
      return run(reference, args);
    });
    await expect(publishModel(failing, updated(), false)).rejects.toThrow("write failed");
    expect(await t.query(api.cfb.team, { id: "3" })).toEqual(before);
    await drain(t);
    const after = await counts(t);
    expect(after).toMatchObject({
      cfbTeams: 6,
      cfbGenerations: 1,
      cfbOverviews: 1,
    });
    // The season can be refreshed again straight away.
    expect((await publishModel(ctx(t), updated(), false)).outcome).toBe("published");
  });

  test("publish refuses a generation whose batches did not all arrive", async () => {
    const t = makeTest();
    const model = season();
    const started = await t.mutation(internal.cfb.store.begin, {
      season: 2025,
      fingerprint: "f",
      expected: { teams: model.teams.length, players: model.players.length },
    });
    if (started.outcome !== "started") throw new Error("expected a new generation");
    await t.mutation(internal.cfb.store.writeTeams, {
      generation: started.generation,
      docs: model.teams,
      bytes: 1,
    });
    await expect(
      t.mutation(internal.cfb.store.publish, {
        generation: started.generation,
        overview: model.overview,
        leaders: model.leaders,
        bytes: 1,
      }),
    ).rejects.toThrow("CFB_GENERATION_INCOMPLETE");
    expect(await t.query(api.cfb.seasons, {})).toEqual([]);
  });

  test("a live writer holds the season; an expired one is abandoned and swept", async () => {
    const t = makeTest();
    const expected = { teams: 1, players: 0 };
    const first = await t.mutation(internal.cfb.store.begin, {
      season: 2025,
      fingerprint: "a",
      expected,
    });
    expect(first.outcome).toBe("started");
    expect(
      await t.mutation(internal.cfb.store.begin, {
        season: 2025,
        fingerprint: "b",
        expected,
      }),
    ).toEqual({
      outcome: "busy",
    });
    await expect(publishModel(ctx(t), season(), false)).rejects.toThrow("CFB_REFRESH_IN_PROGRESS");
    // Another season is independent.
    expect(
      (
        await t.mutation(internal.cfb.store.begin, {
          season: 2024,
          fingerprint: "a",
          expected,
        })
      ).outcome,
    ).toBe("started");
    vi.advanceTimersByTime(LEASE_MS + 1);
    expect((await publishModel(ctx(t), season(), false)).outcome).toBe("published");
    await drain(t);
    const status = await t.query(internal.cfb.store.status, { season: 2025 });
    expect(status.writing).toEqual([]);
    // A writer that lost its lease can no longer write or publish.
    if (first.outcome !== "started") throw new Error("expected a new generation");
    await expect(
      t.mutation(internal.cfb.store.writePlayers, {
        generation: first.generation,
        docs: [],
        bytes: 0,
      }),
    ).rejects.toThrow("CFB_GENERATION_NOT_WRITABLE");
  });

  test("cleanup never deletes a published or in-flight generation", async () => {
    const t = makeTest();
    const result = await publishModel(ctx(t), season(), false);
    const before = await counts(t);
    await t.mutation(internal.cfb.store.cleanup, {
      generation: result.generation as never,
    });
    expect(await counts(t)).toEqual(before);
  });

  test("large seasons are written in bounded batches and swept in bounded pages", async () => {
    const t = makeTest();
    const model = season();
    const clone = (count: number): SeasonModel => ({
      ...model,
      teams: Array.from({ length: TEAM_BATCH * 2 + 3 }, (_, i) => ({
        ...model.teams[0],
        teamId: String(1000 + i),
      })),
      players: Array.from({ length: count }, (_, i) => ({
        ...model.players[0],
        playerId: String(5000 + i),
      })),
    });
    const sizes: number[] = [];
    const recording = ctx(t, (run) => (reference, args) => {
      if (args.docs) sizes.push(args.docs.length);
      return run(reference, args);
    });
    await publishModel(recording, clone(PLAYER_BATCH * 2 + 5), false);
    expect(sizes).toEqual([
      TEAM_BATCH,
      TEAM_BATCH,
      3,
      PLAYER_BATCH,
      PLAYER_BATCH,
      5,
      model.games.length,
      model.boxes.length,
    ]);
    await publishModel(ctx(t), clone(7), false);
    await drain(t);
    expect(await counts(t)).toMatchObject({
      cfbTeams: TEAM_BATCH * 2 + 3,
      cfbPlayers: 7,
      cfbGenerations: 1,
    });
  });

  test("a season with results but no box scores is rejected as a failed download", async () => {
    const t = makeTest();
    await expect(
      publishModel(ctx(t), season({ playerBox: aggregatePlayerBox({}) }), false),
    ).rejects.toThrow("CFB_BOX_SCORES_UNAVAILABLE");
    expect(await counts(t)).toMatchObject({ cfbGenerations: 0 });
  });

  test("the daily job's guard is false until a season has been published", async () => {
    const t = makeTest();
    expect(await t.query(internal.cfb.store.tracked, {})).toBe(false);
    await publishModel(ctx(t), season(), false);
    expect(await t.query(internal.cfb.store.tracked, {})).toBe(true);
  });
});

describe("box scores", () => {
  test("rest packed and read back as the modeled box score", async () => {
    const t = makeTest();
    const model = season();
    await publishModel(ctx(t), model, false);
    const stored = await t.run((db) => db.db.query("cfbGameBoxes").collect());
    expect(stored).toHaveLength(model.boxes.length);
    for (const doc of stored) {
      expect(doc.packed).toBeInstanceOf(ArrayBuffer);
      const { gameId, ...sides } = model.boxes.find((box) => box.gameId === doc.gameId)!;
      expect(doc.packed.byteLength).toBeLessThan(JSON.stringify(sides).length);
      expect((await t.query(api.cfb.game, { id: gameId }))!.box).toEqual(sides);
    }
  });
});

describe("season documents", () => {
  const recruits = {
    year: 2026,
    retrievedAt: 1_768_000_000_000,
    teams: [],
    prospects: [],
  };

  test("the overview and leaders rest packed and read back as modeled", async () => {
    const t = makeTest();
    const model = season();
    await publishModel(ctx(t), model, false);
    const [overview] = await t.run((db) => db.db.query("cfbOverviews").collect());
    const [leaders] = await t.run((db) => db.db.query("cfbLeaders").collect());
    expect(overview.packed).toBeInstanceOf(ArrayBuffer);
    expect(leaders.packed).toBeInstanceOf(ArrayBuffer);
    expect(overview.packed.byteLength).toBeLessThan(JSON.stringify(model.overview).length);
    expect(await t.query(api.cfb.overview, {})).toMatchObject(model.overview);
    expect((await t.query(api.cfb.leaders, {}))!.categories).toEqual(model.leaders);
  });

  test("a recruiting class rests packed and is replaced, not duplicated", async () => {
    const t = makeTest();
    await t.mutation(internal.cfb.recruiting_store.save, recruits);
    await t.mutation(internal.cfb.recruiting_store.save, {
      ...recruits,
      retrievedAt: 5,
    });
    const docs = await t.run((db) => db.db.query("cfbRecruiting").collect());
    expect(docs).toHaveLength(1);
    expect(docs[0].packed).toBeInstanceOf(ArrayBuffer);
    expect(await t.query(api.cfb.recruitingClass, {})).toEqual({
      ...recruits,
      retrievedAt: 5,
      years: [2026],
    });
  });
});

describe("source record", () => {
  const recorded = {
    model: 2,
    assets: [
      {
        url: "https://github.com/o/r/releases/download/t/a.parquet",
        etag: '"a1"',
      },
    ],
    poll: "digest",
  };

  test("is kept for the generation it describes and confirms a check without a download", async () => {
    const t = makeTest();
    const first = await publishModel(ctx(t), season(), false);
    const generation = first.generation as Id<"cfbGenerations">;
    expect(await t.query(internal.cfb.store.source, { season: 2025 })).toBeNull();
    await t.mutation(internal.cfb.store.recordSource, {
      season: 2025,
      generation,
      source: recorded,
    });
    expect(await t.query(internal.cfb.store.source, { season: 2025 })).toEqual({
      ...recorded,
      generation,
    });
    const published = (await t.query(api.cfb.overview, {}))!.retrievedAt;
    vi.setSystemTime(new Date("2026-01-21T12:00:00Z"));
    expect(await t.mutation(internal.cfb.store.confirm, { season: 2025, generation })).toBe(true);
    const checked = (await t.query(api.cfb.overview, {}))!.retrievedAt;
    expect(Math.abs(checked - (published + 86_400_000))).toBeLessThan(1000);
    // An acquisition that cannot be compared forgets the record.
    await t.mutation(internal.cfb.store.recordSource, {
      season: 2025,
      generation,
      source: null,
    });
    expect(await t.query(internal.cfb.store.source, { season: 2025 })).toBeNull();
  });

  test("what the scoreboard said is kept until a refresh reads it again", async () => {
    const t = makeTest();
    const first = await publishModel(ctx(t), season(), false);
    const generation = first.generation as Id<"cfbGenerations">;
    const scores = [{ day: "20260110", digest: "a".repeat(64) }];
    expect(await t.query(internal.cfb.store.scores, { season: 2025 })).toEqual([]);
    expect(await t.query(internal.cfb.store.scores, { season: 2019 })).toEqual([]);
    await t.mutation(internal.cfb.store.recordSource, {
      season: 2025,
      generation,
      source: null,
      scores,
    });
    expect(await t.query(internal.cfb.store.scores, { season: 2025 })).toEqual(scores);
    // A refresh that did not read the scoreboard leaves the record alone.
    await t.mutation(internal.cfb.store.recordSource, {
      season: 2025,
      generation,
      source: recorded,
    });
    expect(await t.query(internal.cfb.store.scores, { season: 2025 })).toEqual(scores);
    await t.mutation(internal.cfb.store.recordSource, {
      season: 2025,
      generation,
      source: null,
      scores: [],
    });
    expect(await t.query(internal.cfb.store.scores, { season: 2025 })).toEqual([]);
  });

  test("never outlives its generation", async () => {
    const t = makeTest();
    const first = await publishModel(ctx(t), season(), false);
    const generation = first.generation as Id<"cfbGenerations">;
    await t.mutation(internal.cfb.store.recordSource, {
      season: 2025,
      generation,
      source: recorded,
    });
    const second = await publishModel(ctx(t), updated(), false);
    expect(second.outcome).toBe("published");
    // The season moved on: the old record no longer answers, and a late check
    // or record for the old generation changes nothing.
    expect(await t.query(internal.cfb.store.source, { season: 2025 })).toBeNull();
    expect(
      await t.mutation(internal.cfb.store.confirm, {
        season: 2025,
        generation,
      }),
    ).toBe(false);
    await t.mutation(internal.cfb.store.recordSource, {
      season: 2025,
      generation,
      source: recorded,
    });
    expect(await t.query(internal.cfb.store.source, { season: 2025 })).toBeNull();
  });
});

describe("results in place", () => {
  // Gamma (home) beats Beta: the result `updated()` models.
  const final = { gameId: "1009", homeId: "3", awayId: "2", homePoints: 31, awayPoints: 3 };
  const scores = [{ day: "20260110", digest: "b".repeat(64) }];
  const apply = (t: Test, finals: (typeof final)[], recorded?: typeof scores) =>
    t.mutation(internal.cfb.store.applyFinals, { season: 2025, finals, scores: recorded });
  const pages = async (t: Test) => ({
    overview: await t.query(api.cfb.overview, {}),
    gamma: await t.query(api.cfb.team, { id: "3" }),
    beta: await t.query(api.cfb.team, { id: "2" }),
    alpha: await t.query(api.cfb.team, { id: "1" }),
    game: await t.query(api.cfb.game, { id: "1009" }),
    played: await t.query(api.cfb.game, { id: "1001" }),
  });

  test("a final shows what a refresh with that result shows, without a new generation", async () => {
    const t = makeTest();
    const first = await publishModel(ctx(t), season(), false);
    const before = await counts(t);
    const stale = await pages(t);
    // Listed twice, as a game between the subdivisions is.
    expect(await apply(t, [final, final])).toBe(1);
    expect(await counts(t)).toEqual(before);
    const status = await t.query(internal.cfb.store.status, { season: 2025 });
    expect(status.active!.generation).toBe(first.generation);
    const rebuilt = makeTest();
    await publishModel(ctx(rebuilt), updated(), false);
    const shown = await pages(t);
    expect(shown).toEqual(await pages(rebuilt));
    expect(shown.gamma!.team.overall).toEqual({ wins: 1, losses: 2, ties: 0 });
    expect(shown.game!.game.home.points).toBe(31);
    expect(shown.overview).not.toEqual(stale.overview);
    expect(shown.alpha).toEqual(stale.alpha);
  });

  test("only a game the season holds without a result is written", async () => {
    const t = makeTest();
    await publishModel(ctx(t), season(), false);
    const stored = await pages(t);
    // A game that already has a result, one with other teams, one it does not hold.
    const played = { ...final, gameId: "1001", homeId: "1", awayId: "2" };
    expect(await apply(t, [played, { ...final, awayId: "4" }, { ...final, gameId: "5" }])).toBe(0);
    expect(await pages(t)).toEqual(stored);
    expect(await apply(t, [final])).toBe(1);
    const amended = await pages(t);
    // A corrected score is the refresh's to publish, not a second write.
    expect(await apply(t, [{ ...final, awayPoints: 10 }])).toBe(0);
    expect(await pages(t)).toEqual(amended);
    // A season that was never published has nothing to complete.
    expect(
      await t.mutation(internal.cfb.store.applyFinals, { season: 2019, finals: [final], scores }),
    ).toBe(0);
    expect(await t.query(internal.cfb.store.scores, { season: 2019 })).toEqual([]);
  });

  test("the season is then due a refresh, which always replaces it", async () => {
    const t = makeTest();
    const first = await publishModel(ctx(t), season(), false);
    const generation = first.generation as Id<"cfbGenerations">;
    const source = {
      model: 2,
      assets: [{ url: "https://github.com/o/r/releases/download/t/a.parquet", etag: '"a1"' }],
      poll: "digest",
    };
    await t.mutation(internal.cfb.store.recordSource, { season: 2025, generation, source });
    // Nothing completed: the source still vouches for the season, and what the
    // scoreboard said is recorded so the same finals are not sent again.
    expect(await apply(t, [{ ...final, gameId: "5" }], scores)).toBe(0);
    expect(await t.query(internal.cfb.store.source, { season: 2025 })).not.toBeNull();
    expect(await t.query(internal.cfb.store.scores, { season: 2025 })).toEqual(scores);
    expect((await t.query(internal.cfb.store.status, { season: 2025 })).active!.fingerprint).toBe(
      first.fingerprint,
    );
    expect(await apply(t, [final], [])).toBe(1);
    expect(await t.query(internal.cfb.store.source, { season: 2025 })).toBeNull();
    expect(await t.query(internal.cfb.store.scores, { season: 2025 })).toEqual([]);
    expect((await t.query(internal.cfb.store.status, { season: 2025 })).active!.fingerprint).toBe(
      first.fingerprint + AMENDED,
    );
    // The scoreboard took the result back: the same modeled season is no
    // longer a no-op, and publishing it removes the result.
    const again = await publishModel(ctx(t), season(), false);
    expect(again.outcome).toBe("published");
    expect(again.fingerprint).toBe(first.fingerprint);
    expect((await t.query(api.cfb.game, { id: "1009" }))!.game.completed).toBe(false);
    expect((await t.query(api.cfb.team, { id: "3" }))!.team.overall).toEqual({
      wins: 0,
      losses: 2,
      ties: 0,
    });
  });
});

describe("public queries", () => {
  const setup = async () => {
    const t = makeTest();
    await publishModel(ctx(t), { ...season(), season: 2024 }, false);
    await publishModel(ctx(t), updated(), false);
    await drain(t);
    return t;
  };

  test("seasons are listed newest first and default to the latest", async () => {
    const t = await setup();
    expect(await t.query(api.cfb.seasons, {})).toEqual([2025, 2024]);
    const latest = (await t.query(api.cfb.overview, {}))!;
    expect(latest).toMatchObject({ season: 2025, seasons: [2025, 2024] });
    expect(Math.abs(latest.retrievedAt - Date.parse("2026-01-20T12:00:00Z"))).toBeLessThan(1000);
    expect((await t.query(api.cfb.overview, { season: 2024 }))!.season).toBe(2024);
    expect(await t.query(api.cfb.overview, { season: 2019 })).toBeNull();
    expect(await t.query(api.cfb.leaders, { season: 2019 })).toBeNull();
  });

  test("overview carries the poll and standings, FBS apart from FCS", async () => {
    const t = await setup();
    const overview = (await t.query(api.cfb.overview, { season: 2025 }))!;
    expect(overview.poll).toMatchObject({ name: "AP Top 25", final: true });
    expect(overview.poll!.ranks[0]).toMatchObject({
      rank: 1,
      teamId: "1",
      record: "5-0",
    });
    expect(overview.fbs[0]).toMatchObject({ name: "Big Test" });
    expect(overview.fbs[0].teams.map((team) => team.name)).toEqual(["Alpha", "Gamma", "Beta"]);
    expect(overview.fcs.map((c) => c.name)).toEqual(["Small Conf"]);
    expect(overview).not.toHaveProperty("generation");
    expect(overview).not.toHaveProperty("_id");
  });

  test("leaders return ranked categories for the season", async () => {
    const t = await setup();
    const leaders = (await t.query(api.cfb.leaders, {}))!;
    expect(leaders.season).toBe(2025);
    expect(leaders.categories.find((c) => c.key === "rushYds")!.rows[0]).toMatchObject({
      name: "Bob Runner",
      value: 180,
    });
  });

  test("team profile: record, schedule, roster and season history", async () => {
    const t = await setup();
    const profile = (await t.query(api.cfb.team, { id: "1" }))!;
    expect(profile).toMatchObject({ season: 2025, seasons: [2025, 2024] });
    expect(profile.team).toMatchObject({
      name: "Alpha",
      overall: { wins: 5, losses: 0, ties: 0 },
    });
    expect(profile.team.schedule).toHaveLength(5);
    expect(profile.roster.find((p) => p.playerId === "101")).toMatchObject({
      name: "Ann Passer",
      position: "QB",
      games: 2,
      stats: { passing: { yds: 400 } },
    });
    expect(profile.roster.find((p) => p.playerId === "106")).toMatchObject({
      games: 0,
      stats: {},
    });
    expect(profile.history.map((h) => [h.season, h.overall.wins, h.conference])).toEqual([
      [2025, 5, "Big Test"],
      [2024, 5, "Big Test"],
    ]);
    // Gamma's record differs between the seasons.
    const gamma = (await t.query(api.cfb.team, { id: "3", season: 2024 }))!;
    expect(gamma.team.overall.wins).toBe(0);
    expect(gamma.history.map((h) => h.overall.wins)).toEqual([1, 0]);
  });

  test("player profile: season statistics, percentiles, team and career", async () => {
    const t = await setup();
    const profile = (await t.query(api.cfb.player, { id: "101" }))!;
    expect(profile).toMatchObject({ season: 2025, seasons: [2025, 2024] });
    expect(profile.player).toMatchObject({
      name: "Ann Passer",
      group: "QB",
      peers: 13,
    });
    expect(profile.player.spider.find((a) => a.key === "passYdsG")).toMatchObject({ value: 200 });
    expect(profile.team).toMatchObject({
      teamId: "1",
      name: "Alpha",
      conference: "Big Test",
      subdivision: "fbs",
    });
    expect(profile.career.map((c) => [c.season, c.team, c.stats.passing?.yds])).toEqual([
      [2025, "Alpha", 400],
      [2024, "Alpha", 400],
    ]);
  });

  test("unknown, malformed and out-of-season identifiers return null", async () => {
    const t = await setup();
    for (const id of ["999999", "abc", "", "1; drop", "1".repeat(13)]) {
      expect(await t.query(api.cfb.team, { id })).toBeNull();
      expect(await t.query(api.cfb.player, { id })).toBeNull();
    }
    expect(await t.query(api.cfb.team, { id: "1", season: 2019 })).toBeNull();
    expect(await t.query(api.cfb.player, { id: "101", season: 2019 })).toBeNull();
    // FCS players are not imported, so there is no profile to return.
    expect(await t.query(api.cfb.player, { id: "501" })).toBeNull();
  });

  test("search finds players and teams by name within the season", async () => {
    const t = await setup();
    const found = (await t.query(api.cfb.search, { query: "passer" }))!;
    expect(found.players).toEqual([
      {
        playerId: "101",
        name: "Ann Passer",
        teamId: "1",
        team: "Alpha",
        position: "QB",
        headshot: expect.stringContaining("/101.png"),
      },
    ]);
    const teams = (await t.query(api.cfb.search, {
      query: "Alpha",
      season: 2024,
    }))!;
    expect(teams.season).toBe(2024);
    expect(teams.teams).toEqual([
      {
        teamId: "1",
        name: "Alpha",
        logo: expect.any(String),
        conference: "Big Test",
        subdivision: "fbs",
      },
    ]);
    expect((await t.query(api.cfb.search, { query: "a" }))!.players).toEqual([]);
    expect(await t.query(api.cfb.search, { query: "passer", season: 2019 })).toBeNull();
  });
});

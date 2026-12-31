import { route } from "./route";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

// Exercise real server validation + routes, stub only I/O/cache boundaries.
const store = {
  getDataset: vi.fn<(season?: number) => Promise<unknown>>(async () => null),
  getAvailableSeasons: vi.fn(async () => [2025]),
  searchPlayers: vi.fn<(input: unknown) => Promise<unknown>>(async () => ({
    players: [],
    total: 0,
    hasMore: false,
  })),
  getPlayerProfile: vi.fn<(id: string, season?: number) => Promise<unknown>>(async () => null),
  readPlayerCareer: vi.fn<(id: string) => Promise<boolean>>(async () => false),
  getTeamProfile: vi.fn<(id: string, season?: number) => Promise<unknown>>(async () => null),
  getGameProfile: vi.fn<(id: string) => Promise<unknown>>(async () => null),
  getGamePlays: vi.fn<(input: unknown) => Promise<unknown>>(async () => ({
    plays: [],
    nextCursor: null,
    available: false,
  })),
};
const invalidate = vi.fn(() => {});
// Stands in for the data cache: runs the read, and records an entry only for a
// read that returned, as the cache stores nothing for one that throws.
const stored = vi.fn<(keys: string[], options: unknown) => void>(() => {});
const remember = async (
  name: string,
  _args: unknown[],
  read: () => Promise<unknown>,
  entry: (result: unknown) => unknown,
) => {
  const result = await read();
  stored([name], entry(result));
  return result;
};
const answer = vi.fn<(question: string, season?: number) => Promise<unknown>>(async () => ({
  title: "Test",
  season: 2025,
  metric: { key: "passingYards", label: "Passing yards" },
  rows: [
    {
      playerId: "123",
      name: "Test",
      team: null,
      position: "QB",
      value: 1,
      rank: 1,
    },
  ],
  sources: [
    { name: "nflverse", url: "https://example.org/input", rows: 20, license: "example" },
    { name: "nflverse", url: "https://example.org/extra", rows: 10, license: "example" },
  ],
  explanation: "Test",
}));
vi.doMock("../../src/lib/football/memory-cache", () => ({ remember, invalidateTag: invalidate }));
vi.doMock("../../src/lib/convex-store", () => ({
  createConvexNflStore: () => store,
  answerConvexQuestion: answer,
}));
const dataset = route((await import("../../routes/api/nfl")).GET);
const search = route((await import("../../routes/api/nfl/players")).GET);
const player = route((await import("../../routes/api/nfl/players/[id]")).GET);
const team = route((await import("../../routes/api/nfl/teams/[id]")).GET);
const game = route((await import("../../routes/api/nfl/games/[id]")).GET);
const plays = route((await import("../../routes/api/nfl/games/[id]/plays")).GET);
const ask = route((await import("../../routes/api/nfl/ask")).GET);
const { getNflDirectory, searchPlayers } = await import("../../src/lib/nfl-server");
const { footballCacheControl, footballCachePolicy, currentFootballSeason } =
  await import("../../src/lib/football/cache-policy");
const { nflErrorResponse, NflError } = await import("../../src/lib/nflread");
const cron = route((await import("../../routes/api/cron/nfl")).GET);
const revalidate = route((await import("../../routes/api/nfl/revalidate")).POST);
const request = (path: string, authorization?: string) =>
  new Request(`http://localhost${path}`, {
    headers: authorization === undefined ? {} : { authorization },
  });
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const season2025 = {
  revalidate: footballCachePolicy(2025).revalidate,
  expire: footballCachePolicy(2025).expire,
  tags: ["football", "football:season:2025"],
};
beforeEach(() => {
  for (const fn of Object.values(store)) fn.mockClear();
  invalidate.mockClear();
  stored.mockClear();
  answer.mockClear();
  delete process.env.CRON_SECRET;
});
afterEach(() => {
  delete process.env.CRON_SECRET;
});
async function safeFailure(response: Response, status: number) {
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.text()).not.toMatch(/synthetic-secret|private-backend/);
}

test("dataset validates bounds and duplicate/unknown arguments before touching storage", async () => {
  for (const query of [
    "season=2025&season=2026",
    "season=1919",
    "season=9999",
    "season=2025.0",
    "season=",
    "secret=x",
    "season=2025%20",
  ]) {
    await safeFailure(await dataset(request(`/api/nfl?${query}`)), 400);
  }
  expect(store.getDataset).not.toHaveBeenCalled();
});
test("public dataset caches only successful non-empty reads and redacts raw failures", async () => {
  const payload = {
    schemaVersion: 1,
    season: 2025,
    players: [{ id: "00-0033873" }],
    sources: [{ name: "nflverse" }],
  };
  store.getDataset.mockResolvedValueOnce(payload);
  const success = await dataset(request("/api/nfl?season=2025"));
  expect(await success.json()).toEqual(payload);
  expect(success.headers.get("cache-control")).toBe(footballCacheControl(2025));
  expect(stored).toHaveBeenCalledWith(["nfl:dataset"], season2025);
  expect(success.headers.get("x-content-type-options")).toBe("nosniff");
  expect(store.getDataset).toHaveBeenCalledWith(2025);
  const empty = await dataset(request("/api/nfl"));
  expect(await empty.json()).toBeNull();
  expect(empty.headers.get("cache-control")).toBe("no-store");
  store.getDataset.mockRejectedValueOnce(new Error("synthetic-secret private-backend"));
  await safeFailure(await dataset(request("/api/nfl")), 503);
});
test("search rejects malformed and unbounded inputs before storage", async () => {
  for (const query of [
    "query=x&query=y",
    "unexpected=x",
    "offset=-1",
    "offset=1.5",
    "limit=0",
    "limit=101",
    "season=9999",
    "query=" + "x".repeat(201),
  ]) {
    await safeFailure(await search(request(`/api/nfl/players?${query}`)), 400);
  }
  expect(store.searchPlayers).not.toHaveBeenCalled();
});
test("search passes literal quotes/wildcards through validated public pagination", async () => {
  const query = "' OR 1=1 -- %_";
  const response = await search(
    request(
      `/api/nfl/players?${new URLSearchParams({ query, season: "2025", limit: "25", offset: "25" })}`,
    ),
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    players: [],
    total: 0,
    hasMore: false,
  });
  expect(store.searchPlayers).toHaveBeenCalledWith(
    expect.objectContaining({
      query: query.toLowerCase(),
      season: 2025,
      limit: 25,
      offset: 25,
    }),
  );
  expect(response.headers.get("cache-control")).toBe("no-store");
});
for (const [name, handler, read] of [
  ["players", player, store.getPlayerProfile],
  ["teams", team, store.getTeamProfile],
  ["games", game, store.getGameProfile],
] as const) {
  test(`${name} profiles validate identities, distinguish missing data and redact failures`, async () => {
    await safeFailure(await handler(request(`/api/nfl/${name}/invalid`), params("invalid")), 400);
    expect(read).not.toHaveBeenCalled();
    const missing = await handler(request(`/api/nfl/${name}/123`), params("123"));
    expect(missing.status).toBe(404);
    expect(missing.headers.get("cache-control")).toBe("no-store");
    expect(await missing.json()).toBeNull();
    read.mockResolvedValueOnce({
      id: "123",
      season: currentFootballSeason(),
      player: { season: currentFootballSeason() },
      game: { season: currentFootballSeason() },
      sources: [{ name: "nflverse" }],
    });
    const success = await handler(request(`/api/nfl/${name}/123`), params("123"));
    expect(success.status).toBe(200);
    expect(success.headers.get("cache-control")).toContain("s-maxage=300");
    read.mockRejectedValueOnce(new Error("synthetic-secret private-backend"));
    await safeFailure(await handler(request(`/api/nfl/${name}/123`), params("123")), 503);
  });
}
test("a career awaiting its published record is asked for once, then read again", async () => {
  const roster = {
    player: { id: "roster-aaaaaaaaaaaaaaaaaaaa", season: 1966, games: null },
    sources: [{ name: "nflverse", url: "https://example.org/1966.parquet" }],
  };
  const filled = {
    player: { ...roster.player, games: 14 },
    sources: [...roster.sources, { name: "NFL.com", url: "https://example.org/players/" }],
  };
  const path = "/api/nfl/players/roster-aaaaaaaaaaaaaaaaaaaa?season=1966";
  const id = params("roster-aaaaaaaaaaaaaaaaaaaa");
  const kept = (keys: string[]) =>
    stored.mock.calls.filter(([stored]) => JSON.stringify(stored) === JSON.stringify(keys));
  const day = { revalidate: footballCachePolicy(1966).revalidate };
  const minutes = { revalidate: footballCachePolicy().revalidate };

  store.getPlayerProfile
    .mockResolvedValueOnce({ ...roster, careerRecord: "unread" })
    .mockResolvedValueOnce(filled);
  store.readPlayerCareer.mockResolvedValueOnce(true);
  const read = await player(request(path), id);
  // The publisher is credited by name alone, and the marker never leaves the server.
  expect(await read.json()).toEqual({
    player: filled.player,
    sources: [{ name: "nflverse" }, { name: "NFL.com" }],
  });
  expect(store.readPlayerCareer).toHaveBeenCalledWith("roster-aaaaaaaaaaaaaaaaaaaa");
  expect(store.getPlayerProfile).toHaveBeenCalledTimes(2);
  expect(kept(["nfl:player"])[0]?.[1]).toMatchObject(day);

  // Nothing could be read: the roster entry is shown and kept only briefly.
  stored.mockClear();
  store.getPlayerProfile.mockClear();
  store.getPlayerProfile.mockResolvedValueOnce({ ...roster, careerRecord: "unread" });
  const waiting = await player(request(path), id);
  expect(waiting.status).toBe(200);
  expect(await waiting.json()).toEqual({ player: roster.player, sources: [{ name: "nflverse" }] });
  expect(store.getPlayerProfile).toHaveBeenCalledTimes(1);
  expect(kept(["nfl:player"])[0]?.[1]).toMatchObject(minutes);
});
test("profiles reject unknown and repeated query arguments before storage", async () => {
  for (const handler of [player, team]) {
    await safeFailure(
      await handler(request("/api/nfl/players/123?season=2025&season=2026"), params("123")),
      400,
    );
  }
  await safeFailure(await game(request("/api/nfl/games/123?season=2025"), params("123")), 400);
  expect(store.getPlayerProfile).not.toHaveBeenCalled();
  expect(store.getTeamProfile).not.toHaveBeenCalled();
  expect(store.getGameProfile).not.toHaveBeenCalled();
});
test("plays validate before reads and all cursor/error/retention responses are uncached", async () => {
  for (const query of [
    "limit=51",
    "limit=0",
    "limit=1.5",
    "cursor=",
    "cursor=bad!",
    "cursor=" + "A".repeat(1004),
    "limit=1&limit=2",
    "season=2025",
  ])
    await safeFailure(
      await plays(request(`/api/nfl/games/123/plays?${query}`), params("123")),
      400,
    );
  expect(store.getGamePlays).not.toHaveBeenCalled();
  const cursor = btoa(JSON.stringify(["snapshot", "123", 50, "signed"]));
  store.getGamePlays.mockRejectedValueOnce(new NflError("INVALID_OR_STALE_PLAY_CURSOR", 400));
  const stale = await plays(
    request(`/api/nfl/games/123/plays?${new URLSearchParams({ cursor })}`),
    params("123"),
  );
  expect(stale.status).toBe(400);
  expect(stale.headers.get("cache-control")).toBe("no-store");
  expect(((await stale.json()) as { code: string }).code).toBe("INVALID_OR_STALE_PLAY_CURSOR");
  const unavailable = await plays(request("/api/nfl/games/123/plays"), params("123"));
  expect(await unavailable.json()).toEqual({
    plays: [],
    nextCursor: null,
    available: false,
  });
  expect(unavailable.headers.get("cache-control")).toBe("no-store");
  store.getGamePlays.mockResolvedValueOnce({
    plays: [{ id: "1", text: "Test", period: null, clock: null, scoringPlay: false }],
    nextCursor: null,
    available: true,
  });
  const success = await plays(request("/api/nfl/games/123/plays?limit=1"), params("123"));
  expect(success.status).toBe(200);
  expect(success.headers.get("cache-control")).toBe("no-store");
  expect(store.getGamePlays).toHaveBeenLastCalledWith({ id: "123", limit: 1 });
  store.getGamePlays.mockRejectedValueOnce(new Error("synthetic-secret private-backend"));
  await safeFailure(await plays(request("/api/nfl/games/123/plays"), params("123")), 503);
  expect(stored).not.toHaveBeenCalled();
});
test("cache keys and question queries are normalized and validated before cache entry", async () => {
  await expect(searchPlayers({ query: "x", season: 9999 })).rejects.toThrow();
  await expect(getNflDirectory(2025, "invalid" as "games")).rejects.toThrow();
  await safeFailure(await ask(request("/api/nfl/ask?question=select%20*%20from%20players")), 400);
  // Only the shared clock was read.
  expect(stored).toHaveBeenCalledTimes(1);
  expect(stored).toHaveBeenCalledWith(["football:today"], { revalidate: 60, tags: [] });
  expect(store.searchPlayers).not.toHaveBeenCalled();
  expect(answer).not.toHaveBeenCalled();
  for (const question of [
    "  PÁTRICK   MAHOMES passing yards in 2025 ",
    "patrick mahomes passing yards in 2025",
  ]) {
    const result = await ask(
      request(`/api/nfl/ask?${new URLSearchParams({ question, season: "2024" })}`),
    );
    expect(result.status).toBe(200);
    const body: unknown = await result.json();
    expect(body).toEqual(expect.objectContaining({ sources: [{ name: "nflverse" }] }));
    expect(result.headers.get("cache-control")).toBe(footballCacheControl(2025));
  }
  expect(answer).toHaveBeenCalledWith("patrick mahomes passing yards in 2025", 2025);
  expect(stored).toHaveBeenCalledWith(["nfl:answer"], season2025);
});
test("a malformed statistic is never published as a successful response", async () => {
  answer.mockResolvedValueOnce({
    kind: "statistics",
    title: "Test",
    season: 2025,
    metric: { key: "passingYards", label: "Passing yards" },
    rows: [{ playerId: "123", name: "Test", team: null, position: "QB", value: null, rank: 1 }],
    sources: [],
    explanation: "Test",
  });
  await safeFailure(
    await ask(request("/api/nfl/ask?question=Passing+yards+leaders&season=2025")),
    503,
  );
});
test("empty questions and serialized cache errors are never successful cache entries", async () => {
  const empty = {
    title: "No matches",
    season: 2025,
    metric: { key: "profile", label: "Players" },
    rows: [],
    matches: [],
    sources: [],
    explanation: "Try another name.",
  };
  answer.mockResolvedValueOnce(empty).mockResolvedValueOnce(empty);
  const result = await ask(request("/api/nfl/ask?question=Patrick%20Mahomes&season=2025"));
  expect(await result.json()).toEqual(empty);
  expect(result.headers.get("cache-control")).toBe("no-store");
  expect(stored).not.toHaveBeenCalled();
  expect(answer).toHaveBeenCalledTimes(2);
  const error = Object.assign(new Error("redacted"), {
    digest: "FOOTBALL_ERROR:400:UNSUPPORTED_QUESTION",
  });
  await safeFailure(nflErrorResponse(error), 400);
});
test("cron fails closed for missing, malformed, oversized and incorrect bearer secrets", async () => {
  for (const secret of [undefined, "synthetic-secret"]) {
    if (secret) process.env.CRON_SECRET = secret;
    for (const auth of [
      undefined,
      "",
      "synthetic-secret",
      "bearer synthetic-secret",
      "Bearer wrong",
      "Bearer synthetic-secret-extra",
      "x".repeat(4097),
    ]) {
      await safeFailure(await cron(request("/api/cron/nfl", auth)), 401);
    }
  }
});
test("retired refresh route returns a non-cacheable moved response after authorization", async () => {
  process.env.CRON_SECRET = "synthetic-secret";
  const response = await cron(request("/api/cron/nfl", "Bearer synthetic-secret"));
  expect(response.status).toBe(410);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(((await response.json()) as { code: string }).code).toBe("REFRESH_MOVED");
  for (const read of Object.values(store)) expect(read).not.toHaveBeenCalled();
  expect(invalidate).not.toHaveBeenCalled();
});
test("cache invalidation authenticates and scopes normal refreshes; global flush is explicit", async () => {
  await safeFailure(await revalidate(request("/api/nfl/revalidate")), 401);
  process.env.CRON_SECRET = "synthetic-secret";
  for (const auth of ["Bearer wrong", "bearer synthetic-secret", "x".repeat(4097)])
    await safeFailure(await revalidate(request("/api/nfl/revalidate", auth)), 401);
  for (const query of [
    "season=9999",
    "season=2025&season=2026",
    "all=false",
    "all=true&season=2025",
    "tag=football",
  ])
    await safeFailure(
      await revalidate(request(`/api/nfl/revalidate?${query}`, "Bearer synthetic-secret")),
      400,
    );
  expect(invalidate).not.toHaveBeenCalled();
  const response = await revalidate(
    request("/api/nfl/revalidate?season=2025", "Bearer synthetic-secret"),
  );
  const scoped = [
    "football:season:2025",
    "football:latest",
    "football:catalog",
    "football:cross-season",
  ];
  expect(await response.json()).toEqual({ revalidated: true, tags: scoped });
  expect(invalidate).toHaveBeenCalledTimes(scoped.length);
  for (const tag of scoped) expect(invalidate).toHaveBeenCalledWith(tag);
  expect(invalidate).not.toHaveBeenCalledWith("football");
  invalidate.mockClear();
  await revalidate(request("/api/nfl/revalidate", "Bearer synthetic-secret"));
  expect(invalidate).toHaveBeenCalledWith(`football:season:${currentFootballSeason()}`);
  expect(invalidate).not.toHaveBeenCalledWith("football");
  invalidate.mockClear();
  await revalidate(request("/api/nfl/revalidate?all=true", "Bearer synthetic-secret"));
  expect(invalidate).toHaveBeenCalledTimes(1);
  expect(invalidate).toHaveBeenCalledWith("football");
  for (const read of Object.values(store)) expect(read).not.toHaveBeenCalled();
});

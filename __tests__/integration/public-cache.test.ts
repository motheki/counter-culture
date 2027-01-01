import { player } from "../fixtures/ui/football";
import { afterAll, afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { createTestEnv } from "void/testing";
import type { KVNamespace } from "void/cloudflare";
import type { CloudContext } from "void";
import { POST } from "../../routes/api/nfl/revalidate";
import {
  currentFootballSeason,
  FOOTBALL_TAG,
  revalidationTags,
} from "../../src/lib/football/cache-policy";
import { invalidateTag, pageLifetime, pageRead } from "../../src/lib/football/memory-cache";
import { invalidatePublic, publicCache, publicStore } from "../../src/lib/football/public-cache";

// Exercise the real Void JSON client, cache policy and server reads. Keep
// expired keys in this fake so the application's own deadline is tested too.
const rows = new Map<string, string>();
const get = vi.fn(
  async (keys: string[]) => new Map(keys.map((key) => [key, rows.get(key) ?? null])),
);
const put = vi.fn(async (key: string, value: string, _options: { expirationTtl: number }) => {
  rows.set(key, value);
});
const namespace = { get, put } as unknown as KVNamespace;
const app = await createTestEnv();
function run<T>(read: () => Promise<T>) {
  return app.run(() => {
    publicCache.set(publicStore(namespace));
    return read();
  });
}

const getTeams = vi.fn(async (_season: number) => [{ id: "1", name: "Fixture" }]);
const getSnapshot = vi.fn(async () => ({ season: 2024, games: [{ id: "1" }], leaders: [] }));
const getDirectory = vi.fn(async (season: number) => ({
  season,
  seasons: [season],
  games: [],
  teams: [{ id: "1", name: "Fixture" }],
  sources: [{ name: "nflverse", url: "https://fixture.invalid/private" }],
}));
const store = {
  getTeams,
  getSnapshot,
  getDirectory,
  getGameProfile: async (id: string) => ({ game: { id } }),
  searchPlayers: vi.fn(async () => ({
    players: [{ ...player, season: currentFootballSeason() }],
    total: 1,
    hasMore: false,
  })),
};
vi.doMock("../../src/lib/convex-store", () => ({ createConvexNflStore: () => store }));
const { getNflTeams } = await import("../../src/lib/nfl-teams-server");
const { getNflDirectory, getGameProfile, getNflSnapshot, searchPlayers } =
  await import("../../src/lib/nfl-server");
const query = vi.fn(async () => ({
  season: 2024,
  games: [{}],
  leaders: [],
  categories: [{}],
  weeks: [{}],
  seeds: [],
}));
vi.doMock("convex/browser", () => ({
  ConvexHttpClient: class {
    query = query;
  },
}));
const { CFB_TAG, getCfbLeaders, getCfbWeeks, getCfbSnapshot } =
  await import("../../src/lib/cfb-server");

const key = "football:v1:nfl:teams:2024";
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.clearAllMocks();
  rows.clear();
  invalidateTag(FOOTBALL_TAG);
  invalidateTag(CFB_TAG);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
afterAll(() => app.dispose());

test("one origin read fills an aggregate, and KV reuse never restarts the clock", async () => {
  const start = Date.now();
  await run(() => Promise.all([getNflTeams(2024), getNflTeams(2024)]));
  await run(() => getNflTeams(2024));
  expect(get).toHaveBeenCalledTimes(1);
  expect(put).toHaveBeenCalledWith(key, expect.any(String), { expirationTtl: 86400 });
  invalidateTag(FOOTBALL_TAG); // discard only this isolate's memory
  vi.setSystemTime(start + 86_399_000);
  await run(async () => {
    pageRead.set(true);
    expect((await getNflTeams(2024))[0].name).toBe("Fixture");
    expect(pageLifetime.get().refreshAt).toBe(start + 86_400_000);
  });
  expect(getTeams).toHaveBeenCalledTimes(1);
  expect(put).toHaveBeenCalledTimes(1);
  vi.setSystemTime(start + 86_400_000);
  await run(() => getNflTeams(2024));
  expect(getTeams).toHaveBeenCalledTimes(2);
  expect(put).toHaveBeenCalledTimes(2);
});

test("a scoped invalidation retires its season and latest, and a global one retires both years", async () => {
  const all = () =>
    run(() => Promise.all([getNflTeams(2023), getNflTeams(2024), getNflSnapshot()]));
  await all();
  expect(put).toHaveBeenCalledWith("football:v1:nfl:snapshot", expect.any(String), {
    expirationTtl: 300,
  });
  const old = rows.get(key)!;
  vi.setSystemTime(Date.now() + 1);
  await invalidatePublic(namespace, revalidationTags(new URLSearchParams("season=2024")));
  // No local invalidation. Simulate another Worker writing an older value after the marker.
  rows.set(key, old);
  vi.setSystemTime(Date.now() + 60_000);
  await all();
  expect(getTeams.mock.calls).toEqual([[2023], [2024], [2024]]);
  expect(getSnapshot).toHaveBeenCalledTimes(2);
  vi.setSystemTime(Date.now() + 1);
  await invalidatePublic(namespace, [FOOTBALL_TAG]);
  vi.setSystemTime(Date.now() + 60_000);
  await all();
  expect(getTeams).toHaveBeenCalledTimes(5);
  expect(getSnapshot).toHaveBeenCalledTimes(3);
});

test("a missing binding, failed KV read or failed background write still serves the origin", async () => {
  expect(await app.run(() => getNflTeams(2020))).toHaveLength(1);
  expect(get).not.toHaveBeenCalled();
  get.mockRejectedValueOnce(new Error("unavailable"));
  expect(await run(() => getNflTeams(2021))).toHaveLength(1);
  expect(put).not.toHaveBeenCalled();
  put.mockRejectedValueOnce(new Error("write limit"));
  expect(await run(() => getNflTeams(2022))).toHaveLength(1);
  expect(put).toHaveBeenCalledTimes(1);
  expect(rows.size).toBe(0);
  vi.setSystemTime(Date.now() + 60_000);
  await run(() => getNflTeams(2022));
  expect(getTeams).toHaveBeenCalledTimes(3);
});

test("an expired KV entry preserves the page fallback during an outage until local expiry", async () => {
  const start = Date.now();
  const original = await run(() => getNflSnapshot());
  const page = () =>
    run(async () => {
      pageRead.set(true);
      const value = await getNflSnapshot();
      expect(pageLifetime.get().refreshAt).toBeLessThanOrEqual(Date.now());
      return value;
    });
  vi.setSystemTime(start + 300_000);
  getSnapshot.mockRejectedValueOnce(new Error("offline"));
  expect(await page()).toEqual(original);
  expect(getSnapshot).toHaveBeenCalledTimes(2);
  vi.setSystemTime(start + 900_000);
  getSnapshot.mockRejectedValueOnce(new Error("offline"));
  await expect(page()).rejects.toThrow("offline");
});

test("a failed refresh followed by a KV outage cannot restore an invalidated snapshot", async () => {
  await run(() => getNflSnapshot());
  vi.setSystemTime(Date.now() + 1);
  await invalidatePublic(namespace, [FOOTBALL_TAG]);
  vi.setSystemTime(Date.now() + 300_000);
  const page = () =>
    run(() => {
      pageRead.set(true);
      return getNflSnapshot();
    });
  getSnapshot.mockRejectedValueOnce(new Error("offline"));
  await expect(page()).rejects.toThrow("offline");
  get.mockRejectedValueOnce(new Error("KV offline"));
  getSnapshot.mockRejectedValueOnce(new Error("still offline"));
  await expect(page()).rejects.toThrow("still offline");
});

test("an operator gets a redacted failure if a shared invalidation did not complete", async () => {
  put.mockRejectedValueOnce(new Error("fixture unavailable"));
  const raw = new Request("https://fixture.invalid/api/nfl/revalidate?all=true", {
    method: "POST",
    headers: { authorization: "Bearer fixture" },
  });
  const response = await POST({
    req: { raw },
    env: { CRON_SECRET: "fixture", KV: namespace },
  } as unknown as CloudContext);
  if (!(response instanceof Response)) throw new Error("Missing API response");
  expect(response.status).toBe(503);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.text()).not.toContain("fixture");
});

test("a transient failure checking markers preserves a fresh copy without extending its deadline", async () => {
  await run(() => getNflSnapshot());
  const start = Date.now();
  vi.setSystemTime(start + 60_000);
  get.mockRejectedValueOnce(new Error("unavailable"));
  await run(() => getNflSnapshot());
  expect(getSnapshot).toHaveBeenCalledTimes(1);
  vi.setSystemTime(start + 300_000);
  await run(() => getNflSnapshot());
  expect(getSnapshot).toHaveBeenCalledTimes(2);
});

test("college aggregates share across cold reads independently of NFL invalidation", async () => {
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://fixture.invalid");
  const reads = () =>
    run(() => Promise.all([getCfbSnapshot(), getCfbLeaders(2024), getCfbWeeks(2024)]));
  await reads();
  expect([...rows.keys()].sort()).toEqual([
    "football:v1:cfb:leaders:2024",
    "football:v1:cfb:snapshot",
    "football:v1:cfb:weeks:2024",
  ]);
  await invalidatePublic(namespace, [FOOTBALL_TAG]);
  invalidateTag(CFB_TAG);
  await reads();
  expect(query).toHaveBeenCalledTimes(3);
  vi.setSystemTime(Date.now() + 300_000);
  await reads();
  expect(query).toHaveBeenCalledTimes(4);
});

test("corrupt and future values miss, and absent, failed or oversized origin reads do not persist", async () => {
  rows.set(key, JSON.stringify({ readAt: Date.now(), value: { code: "BAD_DATA" } }));
  getTeams.mockResolvedValueOnce([]);
  expect(await run(() => getNflTeams(2024))).toEqual([]);
  rows.set(key, JSON.stringify({ readAt: Date.now() + 1, value: [{ id: "1", name: "Future" }] }));
  getTeams.mockRejectedValueOnce(new Error("origin"));
  await run(async () => {
    pageRead.set(true);
    await expect(getNflTeams(2024)).rejects.toThrow("origin");
    expect(pageLifetime.get().refreshAt).toBe(0);
  });
  getTeams.mockResolvedValueOnce([{ id: "1", name: "x".repeat(300_000) }]);
  expect(await run(() => getNflTeams(2024))).toHaveLength(1);
  expect(put).not.toHaveBeenCalled();
});

test("only bounded aggregates reach KV, with no source locations, filters, games or current directories", async () => {
  const current = currentFootballSeason();
  await run(async () => {
    await getNflTeams(current);
    await getNflDirectory(current);
    await getNflDirectory(2024, "teams");
    for (let i = 1; i <= 100; i++) {
      await searchPlayers({ query: "filter" + i, season: 2024 });
      await getGameProfile(String(i));
    }
  });
  expect(get).not.toHaveBeenCalled();
  expect(put).not.toHaveBeenCalled();
  await run(() => getNflDirectory(2024));
  expect([...rows.keys()]).toEqual(["football:v1:nfl:directory:2024"]);
  expect([...rows.values()].join("")).not.toMatch(/fixture\.invalid|filter/);
});

test("only the unfiltered first page of current players is shared across isolates", async () => {
  const season = currentFootballSeason();
  const visit = () => run(() => searchPlayers({ season, query: "" }));
  await visit();
  expect(put).toHaveBeenCalledWith(`football:v1:nfl:players:${season}`, expect.any(String), {
    expirationTtl: 300,
  });
  invalidateTag(FOOTBALL_TAG);
  expect((await visit()).players[0].name).toBe(player.name);
  expect(store.searchPlayers).toHaveBeenCalledTimes(1);
  for (const input of [
    { season: season - 1 },
    { position: "QB" },
    { offset: 25 },
    { team: "1" },
    { limit: 20 },
    { query: "smith" },
  ]) {
    await run(() => searchPlayers({ season, query: "", ...input }));
  }
  expect(get).toHaveBeenCalledTimes(2);
  expect(put).toHaveBeenCalledTimes(1);
});

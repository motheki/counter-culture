import { afterAll, afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { createTestEnv } from "void/testing";
import { modelInsight } from "../../convex/insights/model";
import { pageRead } from "../../src/lib/football/memory-cache";
import { route } from "./route";

// Exercise the real page cache and route. Only the Convex client is replaced.
type Call = (...args: unknown[]) => Promise<unknown>;
const query = vi.fn<Call>();
const mutation = vi.fn<Call>(async () => null);
const action = vi.fn<Call>(async () => null);
vi.doMock("convex/browser", () => ({
  ConvexHttpClient: class {
    query = query;
    mutation = mutation;
    action = action;
  },
}));
const app = await createTestEnv();
const { getGameInsights } = await import("../../src/lib/insights-server");
const get = route((await import("../../routes/api/insights/[id]")).GET);
const check = (id: string, params: string) =>
  get(new Request(`https://example.test/api/insights/${id}?${params}`), {
    params: Promise.resolve({ id }),
  });
const recent = { date: new Date(Date.now() - 86_400_000).toISOString(), completed: true };
const lines = modelInsight(null, { items: [{ provider: { name: "Test" }, spread: -3 }] })!;
const chart = modelInsight(
  { winprobability: [{ homeWinPercentage: 0.55 }, { homeWinPercentage: 1 }] },
  null,
)!;
const old = { final: false, fetchedAt: Date.now(), data: lines };
beforeEach(() => {
  process.env.NEXT_PUBLIC_CONVEX_URL = "https://synthetic-test.convex.cloud";
  query.mockResolvedValue({ final: true, stored: old });
});
afterEach(() => {
  vi.useRealTimers();
  delete process.env.NEXT_PUBLIC_CONVEX_URL;
  vi.clearAllMocks();
});
afterAll(() => app.dispose());

test("a final game bypasses cached pregame lines and refreshes once outside the shared mutation queue", async () => {
  const id = "2026_14_AAA_BBB";
  query.mockResolvedValueOnce({ final: false, stored: old });
  const upcoming = { date: new Date(Date.now() + 86_400_000).toISOString(), completed: false };
  expect(await app.run(() => getGameInsights("nfl", id, upcoming))).toEqual({
    final: false,
    data: lines,
  });
  expect(mutation).not.toHaveBeenCalled();

  const page = () => app.run(() => getGameInsights("nfl", id, recent));
  const pending = { final: true, data: lines, checkUrl: `/api/insights/${id}?league=nfl` };
  expect(await page()).toEqual(pending);
  expect(await page()).toEqual(pending);
  expect(query).toHaveBeenCalledTimes(2);
  expect(mutation).toHaveBeenCalledTimes(1);
  expect(mutation.mock.calls[0]?.[1]).toEqual({ league: "nfl", id });
  // A Worker ends a request left waiting on another request's mutation.
  expect(mutation.mock.calls[0]?.[2]).toEqual({ skipQueue: true });
  expect(action).not.toHaveBeenCalled();

  const first = await check(id, "league=nfl");
  expect(first.status).toBe(202);
  expect(first.headers.get("Cache-Control")).toBe("no-store");
  query.mockResolvedValueOnce({ final: true, stored: { ...old, final: true, data: chart } });
  const ready = await check(id, "league=nfl");
  expect(ready.status).toBe(200);
  expect(ready.headers.get("Cache-Control")).toBe("no-store");
  expect(await ready.json()).toEqual(chart.winProbability);
  expect(mutation).toHaveBeenCalledTimes(1);
  expect(action).not.toHaveBeenCalled();
});

test("a live chart stays visible until the final series is ready", async () => {
  const id = "1006";
  const live = { ...chart, winProbability: chart.winProbability.slice().reverse() };
  const stored = { ...old, data: live };
  const visit = () =>
    app.run(() => {
      pageRead.set(true);
      return getGameInsights("cfb", id, { ...recent, completed: false });
    });
  vi.useFakeTimers({ toFake: ["Date"] });
  query.mockResolvedValueOnce({ final: false, stored }).mockResolvedValue({ final: true, stored });
  expect(await visit()).toEqual({ final: false, data: live });
  // The local live result expires before the page's game status catches up.
  vi.setSystemTime(Date.now() + 301_000);
  expect(await visit()).toEqual({
    final: true,
    data: live,
    checkUrl: "/api/insights/1006?league=cfb",
  });
  expect((await check(id, "league=cfb")).status).toBe(202);
  query.mockResolvedValueOnce({ final: true, stored: { ...old, final: true, data: chart } });
  expect(await (await check(id, "league=cfb")).json()).toEqual(chart.winProbability);
  expect(mutation).toHaveBeenCalledTimes(1);
});

test("a college check is read-only through a failure, an empty refresh, and late points", async () => {
  const id = "1001";
  query
    .mockRejectedValueOnce(new Error("private failure"))
    .mockResolvedValueOnce({ final: true, stored: null })
    .mockResolvedValueOnce({ final: true, stored: { ...old, final: true, data: null } })
    .mockResolvedValueOnce({ final: true, stored: { ...old, final: true, data: lines } })
    .mockResolvedValueOnce({ final: true, stored: { ...old, final: true, data: chart } });
  for (const status of [503, 202, 204, 204, 200]) {
    const response = await check(id, "league=cfb");
    expect(response.status).toBe(status);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.text()).not.toContain("private failure");
  }
  expect(query).toHaveBeenCalledTimes(5);
  expect(query.mock.calls[0]?.[1]).toEqual({ league: "cfb", id });
  expect(action).not.toHaveBeenCalled();
  expect(mutation).not.toHaveBeenCalled();
});

test("one point needs a check, while a complete chart or an old, fresh miss does not", async () => {
  const partial = { ...lines, winProbability: chart.winProbability.slice(0, 1) };
  const stored = { ...old, final: true };
  query
    .mockResolvedValueOnce({ final: true, stored: { ...stored, data: partial } })
    .mockResolvedValueOnce({ final: true, stored: { ...stored, data: chart } })
    .mockResolvedValueOnce({ final: true, stored });
  expect(await app.run(() => getGameInsights("cfb", "1002", recent))).toEqual({
    final: true,
    data: partial,
    checkUrl: "/api/insights/1002?league=cfb",
  });
  expect(await app.run(() => getGameInsights("cfb", "1003", recent))).toEqual({
    final: true,
    data: chart,
  });
  expect(
    await app.run(() => getGameInsights("cfb", "1004", { date: "2020-01-01", completed: true })),
  ).toEqual({ final: true, data: lines });
  expect(mutation).not.toHaveBeenCalled();
  expect(action).not.toHaveBeenCalled();
});

test("a failed first acquisition can recover from storage without starting a second action", async () => {
  const id = "1005";
  query
    .mockResolvedValueOnce({ final: true, stored: null })
    .mockResolvedValueOnce({ final: true, stored: { ...old, final: true, data: chart } });
  action.mockRejectedValueOnce(new Error("connection lost"));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(await app.run(() => getGameInsights("cfb", id, recent))).toEqual({
      final: true,
      data: null,
      checkUrl: "/api/insights/1005?league=cfb",
    });
    const ready = await check(id, "league=cfb");
    expect(await ready.json()).toEqual(chart.winProbability);
    expect(action).toHaveBeenCalledTimes(1);
    expect(mutation).not.toHaveBeenCalled();
  } finally {
    log.mockRestore();
  }
});

test("invalid requests never reach storage and unpublished games start no work", async () => {
  for (const [id, params] of [
    ["bad", "league=cfb"],
    ["123", "league=other"],
    ["123", "league=nfl&league=cfb"],
    ["123", "league=nfl&extra=1"],
  ]) {
    expect((await check(id, params)).status).toBe(400);
  }
  expect(query).not.toHaveBeenCalled();
  query.mockResolvedValueOnce(null);
  expect((await check("123", "league=nfl")).status).toBe(404);
  expect(action).not.toHaveBeenCalled();
  expect(mutation).not.toHaveBeenCalled();
});

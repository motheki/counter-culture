import { afterEach, expect, test, vi } from "vite-plus/test";
// The Convex client every request shares is replaced.
const stored = { final: false, fetchedAt: 0, data: null };
type Call = (...args: unknown[]) => Promise<unknown>;
const query = vi.fn<Call>(async () => ({ final: false, stored }));
const mutation = vi.fn<Call>(async () => null);
const action = vi.fn<Call>(async () => null);
// The data cache is left out: every call reads.
vi.doMock("../../src/lib/football/memory-cache", () => ({
  remember: (_name: string, _args: unknown[], read: Call) => read(),
}));
vi.doMock("convex/browser", () => ({
  ConvexHttpClient: class {
    query = query;
    mutation = mutation;
    action = action;
  },
}));
const { getGameInsights } = await import("../../src/lib/insights-server");
afterEach(() => {
  delete process.env.NEXT_PUBLIC_CONVEX_URL;
});

test("a stale insight is refreshed without joining the shared client's line of mutations", async () => {
  process.env.NEXT_PUBLIC_CONVEX_URL = "https://synthetic-test.convex.cloud";
  expect(await getGameInsights("nfl", "2026_14_AAA_BBB")).toEqual({ final: false, data: null });
  expect(mutation).toHaveBeenCalledTimes(1);
  expect(mutation.mock.calls[0]?.[1]).toEqual({ league: "nfl", id: "2026_14_AAA_BBB" });
  // Queued, a request would wait on a mutation another request sends, and a
  // Worker ends a request left waiting on work that is not its own.
  expect(mutation.mock.calls[0]?.[2]).toEqual({ skipQueue: true });
  expect(action).not.toHaveBeenCalled();
});

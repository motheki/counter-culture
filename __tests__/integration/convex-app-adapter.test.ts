import { afterEach, expect, test, vi } from "vite-plus/test";
// Test public adapter error translation without a deployed backend.
const query = vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => ({
  plays: [],
  nextCursor: null,
  available: false,
}));
vi.doMock("convex/browser", () => ({
  ConvexHttpClient: class {
    query = query;
  },
}));
const { createConvexNflStore } = await import("../../src/lib/convex-store");
const { nflErrorResponse } = await import("../../src/lib/nflread");
afterEach(() => {
  delete process.env.NEXT_PUBLIC_CONVEX_URL;
  query.mockClear();
});
test("signed snapshot cursor errors are safe HTTP 400 responses, not 503 or cached", async () => {
  process.env.NEXT_PUBLIC_CONVEX_URL = "https://synthetic-test.convex.cloud";
  query.mockRejectedValueOnce(
    new Error("[Request ID: private-backend] Server Error: INVALID_OR_STALE_PLAY_CURSOR"),
  );
  const error = await createConvexNflStore()
    .getGamePlays({ id: "123", cursor: "YWJj", limit: 50 })
    .catch((error: unknown) => error);
  const response = nflErrorResponse(error);
  expect(response.status).toBe(400);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({
    code: "INVALID_OR_STALE_PLAY_CURSOR",
    message: "Invalid football request.",
  });
});
test("the public adapter sends only the bounded DTO arguments", async () => {
  process.env.NEXT_PUBLIC_CONVEX_URL = "https://synthetic-test.convex.cloud";
  expect(await createConvexNflStore().getGamePlays({ id: "123", limit: 50 })).toEqual({
    plays: [],
    nextCursor: null,
    available: false,
  });
  expect(query.mock.calls[0]?.[1]).toEqual({ id: "123", limit: 50 });
});

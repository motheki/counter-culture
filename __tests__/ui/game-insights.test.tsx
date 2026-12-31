import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { modelInsight } from "../../convex/insights/model";
import { GameInsights } from "../../src/components/game-insights";
import type { PageInsights, WinProbabilityPoint } from "../../src/lib/insights-server";
import { stubGlobal } from "./stub-global";

// The real chart waits for a layout and IntersectionObserver in the browser.
vi.mock("../../src/components/data/win-probability", () => ({
  WinProbability: ({ points }: { points: WinProbabilityPoint[] }) => (
    <p>Chart of {points.length} plays</p>
  ),
}));

const lines = modelInsight(null, { items: [{ provider: { name: "Test book" }, spread: -3 }] })!;
const points = modelInsight(
  { winprobability: [{ homeWinPercentage: 0.51 }, { homeWinPercentage: 1 }] },
  null,
)!.winProbability;
const nfl = "/api/insights/123?league=nfl";
const cfb = "/api/insights/123?league=cfb";
const pending = { final: true, data: lines, checkUrl: nfl };
const request = vi.fn<typeof fetch>();
const panel = (result: PageInsights) => (
  <GameInsights
    insights={Promise.resolve(result)}
    home={{ abbreviation: "H", score: 7 }}
    away={{ abbreviation: "A", score: 3 }}
  />
);
const tick = async (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

beforeEach(() => {
  vi.useFakeTimers();
  request.mockReset();
  stubGlobal("fetch", request);
});
afterEach(() => vi.useRealTimers());

test("late points replace the placeholder on the same visit and leave betting lines visible", async () => {
  request
    .mockResolvedValueOnce(new Response(null, { status: 202 }))
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(Response.json([null, { home: 10 }]))
    .mockResolvedValueOnce(Response.json(points));
  await act(async () => {
    render(panel(pending));
  });
  expect(screen.getByText("Test book")).toBeTruthy();
  expect(screen.getByLabelText("Loading win probability")).toBeTruthy();
  await tick(11000);
  expect(screen.getByText("Chart of 2 plays")).toBeTruthy();
  expect(screen.getByText("Kickoff: H 51%")).toBeTruthy();
  expect(screen.getByText("Test book")).toBeTruthy();
  expect(request).toHaveBeenCalledWith(nfl, expect.objectContaining({ cache: "no-store" }));
  await tick(120000);
  expect(request).toHaveBeenCalledTimes(4);
});

test.each([
  [204, 1],
  [202, 6],
  [503, 6],
])("a missing chart (HTTP %i) ends in the empty state after %i checks", async (status, count) => {
  request.mockImplementation(async () => new Response(null, { status }));
  await act(async () => {
    render(panel(pending));
  });
  await tick(120000);
  expect(request).toHaveBeenCalledTimes(count);
  expect(screen.getByText("No win probability published for this game")).toBeTruthy();
});

test("switching leagues cancels the old check and ignores even a late response for the same id", async () => {
  const late = Promise.withResolvers<Response>();
  request
    .mockReturnValueOnce(late.promise)
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  const view = await act(async () => render(panel(pending)));
  await tick(1000);
  const signal = request.mock.calls[0]?.[1]?.signal;
  await act(async () => view.rerender(panel({ ...pending, checkUrl: cfb })));
  expect(signal?.aborted).toBe(true);
  await act(async () => late.resolve(Response.json(points)));
  await tick(120000);
  expect(request.mock.calls.map(([url]) => url)).toEqual([nfl, cfb]);
  expect(screen.queryByText(/Chart of/)).toBeNull();
  expect(screen.getByText("No win probability published for this game")).toBeTruthy();
});

test("no check is made for a ready chart or after leaving before the first timer", async () => {
  const view = await act(async () =>
    render(panel({ final: true, data: { ...lines, winProbability: points } })),
  );
  await tick(120000);
  expect(screen.getByText("Chart of 2 plays")).toBeTruthy();
  await act(async () => view.rerender(panel(pending)));
  expect(screen.queryByText(/Chart of/)).toBeNull();
  view.unmount();
  await tick(120000);
  expect(request).not.toHaveBeenCalled();
});

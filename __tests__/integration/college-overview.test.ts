import { expect, test, vi } from "vite-plus/test";
import type { CloudContext } from "void";

const postseason = { seasonType: "postseason", week: 1 };
const regular = { seasonType: "regular", week: 15 };
const leaders = Promise.withResolvers<null>();
const scoreboard = vi.fn(async (input: { week?: number }) => ({
  season: 2026,
  ...(input.week ? postseason : regular),
  games: [],
}));
vi.doMock("../../src/lib/page-data", () => ({ readSeason: async () => 2026 }));
vi.doMock("../../src/lib/cfb-server", () => ({
  getCfbOverview: async () => ({ season: 2026, fbs: [] }),
  getCfbLeaders: () => leaders.promise,
  getCfbWeeks: async () => ({
    season: 2026,
    seasons: [2026],
    weeks: [regular, postseason],
    current: regular,
    seeds: [],
  }),
  getCfbScoreboard: scoreboard,
}));
const { loader } = await import("../../pages/college/index.server");

test("before bowl games begin, the bracket starts without waiting for the leaders", async () => {
  const pending = loader({} as CloudContext);
  try {
    await vi.waitFor(() =>
      expect(scoreboard).toHaveBeenCalledWith({ season: 2026, subdivision: "fbs", ...postseason }),
    );
  } finally {
    leaders.resolve(null);
    await pending;
  }
});

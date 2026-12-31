import { Hono } from "hono";
import type { CloudEnv } from "void";
import { expect, test, vi } from "vite-plus/test";

vi.mock("../../src/lib/nfl-server", () => ({
  getFootballToday: async () => "2027-01-18",
  getNflDirectory: async (season = 2027) => ({
    season,
    seasons: [2027, 2026],
    teams: [],
    games: [],
  }),
}));

import { directoryData } from "../../src/lib/page-data";

test("a new schedule does not displace January's playoffs unless explicitly selected", async () => {
  const app = new Hono<CloudEnv>();
  app.get("/nfl", async (c) => c.json(await directoryData(c)));
  const read = async (query: string) => (await app.request("/nfl" + query)).json();
  expect(await read("")).toMatchObject({ directory: { season: 2026 } });
  expect(await read("?season=2027")).toMatchObject({ directory: { season: 2027 } });
});

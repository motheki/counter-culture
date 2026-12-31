import { describe, expect, test } from "vite-plus/test";
import { readFileSync } from "node:fs";
import {
  hexColor,
  teamStyle,
  number,
  seasonValue,
  validId,
  gameStatus,
  imageUrl,
} from "../../src/components/nfl-ui";
import { hasValues } from "../../src/components/nfl/metric-chart";
import { standings, divisions } from "../../src/components/nfl/standings";
import { teamGame } from "../../src/components/nfl/game-bits";
import { seasonWeeks } from "../../src/components/nfl/weeks";
import { searchUrl } from "../../src/components/use-nfl-search";
import type { NflGame, NflTeam } from "../../src/lib/nfl-types";
const file = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
describe("UI data safety", () => {
  test("missing, nonfinite and zero values remain distinct", () => {
    expect(number(null)).toBe("—");
    expect(number(undefined)).toBe("—");
    expect(number(NaN)).toBe("—");
    expect(number(Infinity)).toBe("—");
    expect(number(0)).toBe("0");
  });
  test("only full hex colors enter CSS; text tokens stay separate", () => {
    expect(hexColor("004c54")).toBe("#004C54");
    expect(hexColor("#FFFFFF")).toBe("#FFFFFF");
    for (const color of [
      "red",
      "#fff",
      "#123456; color:red",
      "url(https://example.com)",
      "</style>",
    ])
      expect(hexColor(color)).toBeUndefined();
    expect(teamStyle()).toEqual({});
    expect(file("src/globals.css")).toContain("--team-chart: color-mix");
    expect(file("src/globals.css")).toContain("--team-accent:");
  });
  test("season and numeric ESPN identifiers validate strictly", () => {
    expect(seasonValue("1920", 2026)).toBe(1920);
    expect(seasonValue(undefined, 2026)).toBeUndefined();
    for (const season of ["1919", "2027", "2026x", "", ["2025", "2026"]])
      expect(() => seasonValue(season, 2026)).toThrow();
    expect(validId("3139477")).toBe(true);
    expect(validId("KC")).toBe(false);
    expect(validId("1 OR 1=1")).toBe(false);
  });
  test("scores alone never imply a completed game", () => {
    expect(gameStatus({ homeScore: 7, awayScore: 0, completed: false } as NflGame)).not.toBe(
      "Final",
    );
  });
  test("image URLs reject executable and insecure protocols", () => {
    expect(imageUrl("javascript:alert(1)")).toBeUndefined();
    expect(imageUrl("http://example.com/a.png")).toBeUndefined();
    expect(imageUrl("https://example.com/a.png")).toBe("https://example.com/a.png");
  });
});
describe("bounded search", () => {
  test("calls server GET with encoded filters and capped pagination", () => {
    const url = new URL(
      searchUrl({
        query: " O'Neal & Smith ",
        season: 2026,
        position: "QB",
        offset: 100000,
        limit: 100000,
      }),
      "https://example.com",
    );
    expect(url.pathname).toBe("/api/nfl/players");
    expect(url.searchParams.get("query")).toBe("O'Neal & Smith");
    expect(url.searchParams.get("limit")).toBe("25");
    expect(url.searchParams.get("offset")).toBe("4000");
  });
  test("main pages never load the full dataset; client never loads WASM", () => {
    for (const page of [
      "pages/index.server.ts",
      "pages/nfl/index.server.ts",
      "pages/nfl/players/index.server.ts",
    ])
      expect(file(page)).not.toContain("getNflDataset");
    expect(file("src/components/home-panels.tsx")).not.toContain("getNflDataset");
    expect(file("src/components/nfl-snapshot.tsx")).not.toContain("getNflDataset");
    expect(file("src/components/use-nfl-search.ts")).not.toMatch(/wasm|Worker/);
    expect(file("src/components/use-nfl-search.ts")).toContain("controller.abort()");
  });
});
describe("chart integrity", () => {
  test("missing data does not render a chart but observed zero does", () => {
    expect(hasValues([{ label: "2026", value: null }])).toBe(false);
    expect(hasValues([{ label: "2026", value: 0 }])).toBe(true);
  });
  test("charts are lazy, accessible and only mount on request", () => {
    expect(file("src/components/nfl/metric-chart.tsx")).toContain("lazy(");
    expect(file("src/components/nfl/nfl-bar-chart.tsx")).toContain("accessibilityLayer");
    expect(file("src/components/nfl/percentile-radar.tsx")).toContain("lazy(");
    // Only the chosen view is mounted, so a chart never loads behind a table.
    expect(file("src/components/nfl/switch-panel.tsx")).toContain(": view?.content");
  });
});
describe("standings and results", () => {
  const team = (id: string, division: string): NflTeam => ({
    id,
    name: `Club ${id}`,
    conference: division.slice(0, 3),
    division,
    logo: null,
  });
  const game = (
    id: string,
    away: string,
    home: string,
    awayScore: number | null,
    homeScore: number | null,
    extra: Partial<NflGame> = {},
  ): NflGame => ({
    id,
    season: 2026,
    week: 1,
    seasonType: "REG",
    date: `2026-09-${id.padStart(2, "0")}T17:00:00Z`,
    awayTeam: away,
    homeTeam: home,
    awayScore,
    homeScore,
    completed: true,
    ...extra,
  });
  test("records count completed regular-season games only, with ties and division games", () => {
    const teams = [team("1", "AFC East"), team("2", "AFC East"), team("3", "NFC West")];
    const rows = standings(teams, [
      game("1", "1", "2", 20, 17),
      game("2", "2", "1", 10, 10),
      game("3", "3", "1", 30, 3),
      game("4", "1", "3", 7, 0, { seasonType: "PRE" }),
      game("5", "1", "3", null, null, { completed: false }),
      game("6", "2", "3", 21, null),
    ]);
    const first = rows.get("1")!;
    expect(first.overall).toEqual({ w: 1, l: 1, t: 1 });
    expect(first.division).toEqual({ w: 1, l: 0, t: 1 });
    expect(first.home).toEqual({ w: 0, l: 1, t: 1 });
    expect(first.pointsFor).toBe(33);
    expect(first.recent).toEqual(["L", "T", "W"]);
    const order = divisions([...rows.values()]);
    expect(order.map((table) => table.division)).toEqual(["AFC East", "NFC West"]);
    expect(order[0].teams.map((row) => row.team.id)).toEqual(["1", "2"]);
    expect(rows.get("2")!.rank).toBe(2);
  });
  test("an unscored or incomplete game has no outcome", () => {
    expect(teamGame(game("1", "1", "2", 20, 17), "1").outcome).toBe("W");
    expect(teamGame(game("1", "1", "2", 20, 17), "2").outcome).toBe("L");
    expect(teamGame(game("1", "1", "2", 7, 7), "2").outcome).toBe("T");
    expect(teamGame(game("1", "1", "2", 7, 0, { completed: false }), "1").outcome).toBeNull();
    expect(teamGame(game("1", "1", "2", null, 0), "1").outcome).toBeNull();
  });
  test("weeks keep preseason, regular season and playoffs apart and in order", () => {
    const rows = [
      game("3", "1", "2", null, null, {
        seasonType: "POST",
        week: 1,
        completed: false,
      }),
      game("1", "1", "2", 3, 0, { seasonType: "PRE", week: 1 }),
      game("2", "1", "2", 3, 0, { seasonType: "REG", week: 1 }),
    ];
    expect(seasonWeeks(rows).map((week) => week.key)).toEqual(["PRE-1", "REG-1", "POST-1"]);
  });
});
test("the NFL overview draws the playoff bracket above everything but its header", () => {
  const page = file("pages/nfl/index.tsx");
  const bracket = page.indexOf("<PlayoffSection");
  expect(bracket).toBeGreaterThan(page.lastIndexOf("<PageHeader"));
  expect(bracket).toBeLessThan(page.indexOf('id="results"'));
  // Shown only when there is one: the overview carries no "not yet" note.
  expect(page).toContain("{bracket && (");
});
test("a saved link opens in a browser under the site name", () => {
  expect(JSON.parse(file("public/manifest.webmanifest"))).toMatchObject({
    name: "Counter Culture",
    short_name: "Counter Culture",
    display: "browser",
  });
});

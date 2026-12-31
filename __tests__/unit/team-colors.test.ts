import { describe, expect, test } from "vite-plus/test";
import { readFileSync } from "node:fs";
import { contrast, teams } from "@sportsdataverse/sdvplot";
import { cfbTeamStyle } from "../../src/components/cfb-ui";
import { chartStyle, matchupStyle, teamStyle } from "../../src/components/nfl-ui";
import {
  CHART_SURFACE,
  matchupChartColors,
  teamChartColor,
} from "../../src/lib/football/team-colors";

const css = readFileSync(new URL("../../src/globals.css", import.meta.url), "utf8");
/** Custom properties are not in React's style type. */
const vars = (style: object) => style as Record<string, string>;
const SEA = "26";
const NE = "17";

describe("team chart colors", () => {
  test("the surface the colors are picked against is the card token", () => {
    const card = [...css.matchAll(/--card:\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => m[1]);
    expect(card).toEqual([CHART_SURFACE.light, CHART_SURFACE.dark]);
  });

  test("every NFL club gets a brand color that keeps 3:1 on the card in both themes", async () => {
    const clubs = await teams("nfl");
    expect(clubs).toHaveLength(32);
    for (const club of clubs) {
      const color = await teamChartColor("nfl", club.team_id);
      expect(color, club.name ?? club.team_id).not.toBeNull();
      expect(contrast(color!.light, CHART_SURFACE.light)).toBeGreaterThanOrEqual(3);
      expect(contrast(color!.dark, CHART_SURFACE.dark)).toBeGreaterThanOrEqual(3);
    }
    // The primary where it reads, the secondary where it does not.
    expect(await teamChartColor("nfl", SEA)).toEqual({
      light: "#002244",
      dark: "#69be28",
    });
  });

  test("two clubs with the same primary are told apart", async () => {
    // Seattle and New England are both #002244.
    const colors = await matchupChartColors("nfl", SEA, NE);
    expect(colors).toEqual({
      home: { light: "#002244", dark: "#69be28" },
      away: { light: "#c60c30", dark: "#c60c30" },
    });
    // The picks follow the clubs, not the order: each keeps a color of its own.
    const swapped = await matchupChartColors("nfl", NE, SEA);
    expect(swapped!.home.light).not.toBe(swapped!.away.light);
  });

  test("every NFL game gets two distinct, readable colors", async () => {
    const ids = (await teams("nfl")).map((club) => club.team_id);
    for (const home of ids)
      for (const away of ids) {
        if (home === away) continue;
        const colors = (await matchupChartColors("nfl", home, away))!;
        for (const theme of ["light", "dark"] as const) {
          expect(colors.home[theme]).not.toBe(colors.away[theme]);
          for (const side of [colors.home, colors.away])
            expect(contrast(side[theme], CHART_SURFACE[theme])).toBeGreaterThanOrEqual(2.5);
        }
      }
  });

  test("college clubs resolve by the same ids", async () => {
    // Alabama and Georgia: two crimsons.
    const colors = await matchupChartColors("cfb", "333", "61");
    expect(colors!.home.light).not.toBe(colors!.away.light);
    expect(await teamChartColor("cfb", "333")).not.toBeNull();
  });

  test("an unknown club gets no brand color, and a game needs both", async () => {
    expect(await teamChartColor("nfl", "999")).toBeNull();
    expect(await teamChartColor("nfl", null)).toBeNull();
    expect(await teamChartColor("cfb", "not-a-team")).toBeNull();
    expect(await matchupChartColors("nfl", SEA, "999")).toBeNull();
    expect(await matchupChartColors("nfl", SEA, SEA)).toBeNull();
    expect(await matchupChartColors("nfl", undefined, NE)).toBeNull();
  });

  test("only full hex colors reach the page, and CSS picks the theme", () => {
    const chart = { light: "#002244", dark: "#69be28" };
    expect(vars(chartStyle(chart))).toEqual({
      "--team-light": "#002244",
      "--team-dark": "#69BE28",
    });
    expect(chartStyle({ light: "red", dark: "#69be28" })).toEqual({});
    expect(teamStyle({ color: "002244" } as never, chart)).toMatchObject({
      "--team-color": "#002244",
      "--team-light": "#002244",
    });
    expect(cfbTeamStyle(null, chart)).toEqual(chartStyle(chart));
    expect(
      vars(
        matchupStyle({
          home: chart,
          away: { light: "#c60c30", dark: "#c60c30" },
        }),
      ),
    ).toEqual({
      "--home-light": "#002244",
      "--home-dark": "#69BE28",
      "--away-light": "#C60C30",
      "--away-dark": "#C60C30",
    });
    expect(matchupStyle(null)).toEqual({});
    expect(matchupStyle({ home: chart, away: { light: "url(x)", dark: "#c60c30" } })).toEqual({});
    // Without a pick, a game keeps the neutral pair and a club the clamped color.
    expect(css).toContain("--home-chart: var(--home-light, var(--chart-1))");
    expect(css).toContain("--away-chart: var(--away-dark, var(--chart-4))");
    expect(css).toMatch(/\.team-brand \{\s*--team-chart: var\(--team-light\)/);
    expect(css).toMatch(/\.team-brand \{\s*--team-chart: var\(--team-dark\)/);
  });
});

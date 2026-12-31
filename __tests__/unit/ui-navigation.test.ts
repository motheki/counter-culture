import { describe, expect, test } from "vite-plus/test";
import { existsSync } from "node:fs";
import { movedPage } from "../../src/lib/redirects";
import {
  activeLeague,
  activeSection,
  LEAGUES,
  sectionCrumbs,
  sectionHref,
} from "../../src/components/layout/nav-config";
import { gameHref, nflHref, playerHref, teamHref } from "../../src/components/nfl-ui";

const root = new URL("../../", import.meta.url);
const pageFor = (href: string) =>
  [`pages${href}/index.tsx`, `pages${href}.tsx`]
    .map((path) => new URL(path, root).pathname)
    .find((path) => existsSync(path)) ?? "";

describe("navigation config", () => {
  test("both leagues share one section structure and every entry is a real page", () => {
    for (const league of LEAGUES) {
      expect(league.sections[0]).toMatchObject({
        id: "overview",
        href: league.href,
      });
      for (const section of league.sections) {
        expect(section.href.startsWith(league.href)).toBe(true);
        expect(existsSync(pageFor(section.href)), `${section.href} has no page`).toBe(true);
      }
    }
    expect(LEAGUES.map((league) => league.id)).toEqual(["nfl", "college"]);
  });

  test("the active league and section follow the URL; overview matches only itself", () => {
    expect(activeLeague("/")).toBeUndefined();
    expect(activeLeague("/sources")).toBeUndefined();
    expect(activeLeague("/nfl/players/00-1")?.id).toBe("nfl");
    expect(activeLeague("/college")?.id).toBe("college");
    expect(activeLeague("/nflx")).toBeUndefined();
    expect(activeSection("/nfl")?.id).toBe("overview");
    expect(activeSection("/nfl/players")?.id).toBe("players");
    expect(activeSection("/nfl/players/00-1")?.id).toBe("players");
    expect(activeSection("/nfl/games/2024_01_KC_BAL")?.id).toBe("games");
    expect(activeSection("/college/players/101")?.id).toBe("players");
    expect(activeSection("/college/teams/1")?.id).toBe("teams");
    expect(activeSection("/college/games/401")?.id).toBe("games");
  });

  test("section links keep a valid season; breadcrumbs lead back up the hierarchy", () => {
    expect(sectionHref("/nfl/teams", "2024")).toBe("/nfl/teams?season=2024");
    expect(sectionHref("/nfl/teams", "20x4")).toBe("/nfl/teams");
    expect(sectionHref("/nfl/teams", null)).toBe("/nfl/teams");
    expect(sectionCrumbs("nfl", "teams", 2024)).toEqual([
      { label: "NFL", href: "/nfl?season=2024" },
      { label: "Teams", href: "/nfl/teams?season=2024" },
    ]);
    expect(sectionCrumbs("college")).toEqual([{ label: "College", href: "/college" }]);
  });

  test("NFL href helpers point under /nfl", () => {
    expect(playerHref("00-0033873", 2023)).toBe("/nfl/players/00-0033873?season=2023");
    expect(teamHref("KC")).toBe("/nfl/teams/KC");
    expect(gameHref("2024_01_KC_BAL")).toBe("/nfl/games/2024_01_KC_BAL");
    expect(nflHref("leaders", 2025)).toBe("/nfl/leaders?season=2025");
    expect(nflHref("")).toBe("/nfl");
  });
});

describe("moved routes", () => {
  test.each([
    ["/players/123?season=2024", "/nfl/players/123?season=2024"],
    ["/players", "/nfl/players"],
    ["/games/123", "/nfl/games/123"],
    ["/teams", "/nfl/teams"],
    ["/teams/KC", "/nfl/teams/KC"],
    ["/games", "/nfl/games"],
    ["/college/search?query=ole+miss&season=2025", "/college/players?season=2025&q=ole+miss"],
    ["/college/search?q=texas", "/college/players?q=texas"],
    ["/methodology", "/sources#methodology"],
  ])("redirects %s permanently", (from, to) => {
    const origin = "https://example.org";
    const response = movedPage(new URL(from, origin));
    expect(response?.status).toBe(308);
    expect(response?.headers.get("location")).toBe(origin + to);
  });

  test("the old route files are gone and the new ones exist", () => {
    for (const old of [
      "players/[id]",
      "teams",
      "teams/[id]",
      "games",
      "games/[id]",
      "college/search",
    ])
      expect(existsSync(pageFor("/" + old))).toBe(false);
    for (const page of [
      "",
      "/nfl",
      "/nfl/leaders",
      "/college/players",
      "/college/teams",
      "/college/games",
      "/college/games/[id]",
    ])
      expect(existsSync(pageFor(page || "/"))).toBe(true);
  });
});

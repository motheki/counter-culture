// Synthetic teams and postseason fixtures only.
import "./mocks/navigation";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vite-plus/test";
import GamesPage from "../../pages/nfl/games";
import { teamSeason } from "../../src/components/nfl/team-season";
import { NflTeamProfile } from "../../src/components/nfl-team-profile";
import { NflGameProfile } from "../../src/components/nfl-game-profile";
import { latestResults, nextGames } from "../../src/components/nfl-snapshot";
import type { NflGame } from "../../src/lib/nfl-types";
import { away, gameProfile, home, teamProfile } from "../fixtures/ui/football";

const teams = ["AFC", "NFC"].flatMap((conference) =>
  Array.from({ length: 6 }, (_, index) => ({
    ...home,
    conference,
    id: `${conference}${index}`,
    name: `Test ${conference} ${index}`,
    abbreviation: `${conference}${index}`,
  })),
);
const games: NflGame[] = Array.from({ length: 6 }, (_, index) => ({
  id: `2026_19_T${String.fromCharCode(65 + index)}A_T${String.fromCharCode(65 + index)}H`,
  season: 2026,
  seasonType: "POST",
  week: 19,
  awayTeam: teams[index * 2].id,
  homeTeam: teams[index * 2 + 1].id,
  date: index < 2 ? "2027-01-16T21:30:00Z" : "2027-01-17T18:00:00Z",
  completed: index < 2,
  awayScore: index < 2 ? 17 : null,
  homeScore: index < 2 ? 27 : null,
}));
function page(schedule: NflGame[], today = "2027-01-17") {
  return (
    <GamesPage
      directory={{
        season: 2026,
        seasons: [2027, 2026, 2025],
        games: schedule,
        teams,
      }}
      today={today}
      week={undefined}
      upcoming={undefined}
    />
  );
}

test("Wild Card weekend stays in the football season with all six links across results and upcoming", async () => {
  const user = userEvent.setup();
  render(page(games));
  const region = screen.getByRole("region", { name: "Playoffs" });
  const bracket = within(region).getByRole("group", { name: "2026 NFL playoff bracket" });
  expect(
    within(bracket)
      .getAllByRole("link", { name: /Wild Card,/ })
      .map((link) => link.getAttribute("href")),
  ).toEqual(games.map((game) => `/nfl/games/${game.id}`));
  expect(
    within(bracket).getAllByRole("link", { name: /scheduled Jan 17, 2027, 18:00 UTC/ }),
  ).toHaveLength(4);
  expect(within(bracket).getAllByRole("link", { name: /, final/ })).toHaveLength(2);
  expect(within(bracket).getAllByText("No. 1 seed · Bye")).toHaveLength(2);
  expect(screen.getByRole("combobox", { name: "Results week" }).textContent).toContain("Wild Card");
  expect(screen.getByRole("combobox", { name: "Upcoming week" }).textContent).toContain(
    "Wild Card",
  );
  expect(latestResults(games, "2027-01-17").label).toBe("Wild Card");
  expect(nextGames(games, "2027-01-17").label).toBe("Wild Card");
  const heading = within(bracket).getByText("Super Bowl");
  const scroll = vi.spyOn(heading, "scrollIntoView");
  await user.click(within(region).getByRole("button", { name: "Super Bowl" }));
  expect(scroll).toHaveBeenCalledWith({ block: "nearest", inline: "start" });
});

test("January and February keep open rounds even with a newer season listed", () => {
  const { rerender } = render(page([]));
  expect(screen.getByRole("link", { name: "See the 2025 playoffs" }).getAttribute("href")).toBe(
    "/nfl/games?season=2025#playoffs",
  );
  const bracket = () => within(screen.getByRole("group", { name: "2026 NFL playoff bracket" }));
  rerender(page(games.slice(0, 1), "2027-02-01"));
  expect(bracket().getAllByRole("link")).toHaveLength(1);
  expect(bracket().getByText("Super Bowl")).toBeTruthy();
  rerender(page(games.slice(0, 1), "2027-03-01"));
  expect(bracket().queryByText("Super Bowl")).toBeNull();
});

test("an upcoming playoff game and its team link back to that season's bracket", () => {
  const game = { ...games[2], week: 20, awayTeam: away.id, homeTeam: home.id };
  const { unmount } = render(
    <NflTeamProfile
      profile={{ ...teamProfile, games: [game] }}
      context={teamSeason({ ...teamProfile, games: [game] }, [home, away])}
      teams={[home, away]}
      seasons={[2026]}
      asOfDate="2027-01-17"
    />,
  );
  function checkLink() {
    expect(screen.getByRole("link", { name: "Playoff bracket" }).getAttribute("href")).toBe(
      "/nfl/games?season=2026#playoffs",
    );
    expect(screen.getByTitle("Playoffs: Divisional").textContent).toBe("DIV");
  }
  checkLink();
  unmount();
  render(
    <NflGameProfile
      profile={{ ...gameProfile, game, playerStats: [], teamStats: [], plays: [] }}
    />,
  );
  checkLink();
});

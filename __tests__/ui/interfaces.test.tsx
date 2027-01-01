import { stubGlobal } from "./stub-global";
import { run } from "./agent-steps";
import { push, Routed } from "./mocks/navigation";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createAgent } from "@ui-sdk/react/agent";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { NflExplorer } from "../../src/components/nfl-explorer";
import { NflQuestion } from "../../src/components/nfl-question";
import { DivisionGrid } from "../../src/components/nfl/division-grid";
import { divisionStandings } from "../../src/components/nfl/standings";
import { NflGames } from "../../src/components/nfl-games";
import { teamSeason } from "../../src/components/nfl/team-season";
import { NflTeamProfile } from "../../src/components/nfl-team-profile";
import { MetricChart } from "../../src/components/nfl/metric-chart";
import { TeamRoster } from "../../src/components/nfl/team-roster";
import { games, home, away, player, teamProfile } from "../fixtures/ui/football";

const agent = createAgent();
const initial = { players: [player], total: 30, hasMore: true };
afterEach(() => {
  vi.clearAllMocks();
});

function names(expected: string[]) {
  const snapshot = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== "more");
  for (const entry of snapshot) expect(entry.label, `${entry.component} is unnamed`).toBeTruthy();
  for (const label of expected) expect(snapshot.map((entry) => entry.label)).toContain(label);
  return snapshot;
}
const change = (ref: string, action: string, args: unknown[] = []) =>
  run(agent, { ref, action, args });

test("agents can choose filters, page results and navigate seasons", async () => {
  const fetcher = vi.fn(async () => new Response(JSON.stringify(initial), { status: 200 }));
  stubGlobal("fetch", fetcher);
  render(
    <Routed>
      {(query) => (
        <NflExplorer
          initial={initial}
          season={Number(query.get("season") ?? 2026)}
          seasons={[2026, 2025]}
          teams={[home, away]}
        />
      )}
    </Routed>,
  );
  names(["Position", "Team", "Season", "Previous", "Next"]);
  await change("Next", "press");
  await waitFor(() =>
    expect(fetcher).toHaveBeenLastCalledWith(
      expect.stringContaining("offset=25"),
      expect.anything(),
    ),
  );
  await screen.findByText("26–26 of 30");
  await change("Previous", "press");
  await screen.findByText("1–1 of 30");
  const choices = await agent.query({ within: "Position" });
  expect(Array.isArray(choices)).toBe(true);
  const qb =
    Array.isArray(choices) &&
    choices.flatMap((entry) => entry.items ?? []).find((entry) => entry.label === "QB");
  expect(qb).toBeTruthy();
  await change("Position", "setValue", [qb && qb.label]);
  await change("Team", "setValue", [home.name]);
  await waitFor(() =>
    expect(fetcher).toHaveBeenLastCalledWith(
      expect.stringContaining("position=QB&team=991"),
      expect.anything(),
    ),
  );
  // Filters are kept in the address without a navigation.
  expect(location.search).toContain("position=QB");
  expect(push).not.toHaveBeenCalled();
  await change("Season", "setValue", ["2025"]);
  expect(push).toHaveBeenCalledWith("/nfl/players?season=2025&position=QB&team=991", {
    resolveOn: "data",
  });
});

test("agents can ask questions and explore any statistic from the leaders page", async () => {
  const fetcher = vi.fn(async () => new Response(JSON.stringify(initial), { status: 200 }));
  stubGlobal("fetch", fetcher);
  render(<NflQuestion season={2026} />);
  names(["Your football question", "Explore a statistic", "Ask"]);
  await change("Your football question", "setValue", ["Passing yards leaders"]);
  await change("Ask", "press");
  await waitFor(() =>
    expect(fetcher).toHaveBeenCalledWith(
      expect.stringContaining("question=Passing+yards+leaders"),
      expect.anything(),
    ),
  );
  await screen.findByText("Answer unavailable");
  // The statistic picker is searchable: its items are listed while it is open.
  await change("Explore a statistic", "setQuery", ["after contact"]);
  await change("Explore a statistic", "setOpen", [true]);
  const statistics = await agent.query({
    within: "Explore a statistic",
    text: "Rushing yards after contact",
  });
  expect(
    Array.isArray(statistics) &&
      statistics.some((entry) =>
        entry.items?.some((item) => item.label === "Rushing yards after contact"),
      ),
  ).toBe(true);
  await change("Explore a statistic", "setValue", ["Passing yards"]);
  await waitFor(() =>
    expect(fetcher).toHaveBeenCalledWith(
      expect.stringContaining("question=Passing+yards+leaders+in+2026"),
      expect.anything(),
    ),
  );
});

test("the team directory lists every club in its division with its record", async () => {
  render(
    <DivisionGrid
      tables={divisionStandings(
        [home, away],
        [{ ...games[1], completed: true, awayScore: 7, homeScore: 0 }],
      )}
      season={2026}
    />,
  );
  const division = screen.getByRole("table", {
    name: "Test Division standings",
  });
  expect(division.textContent).toContain("1-0");
  expect(division.textContent).toContain("0-1");
  expect(division.textContent).toContain("+7");
  expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toContain(
    "/nfl/teams/991?season=2026",
  );
});

test("upcoming games and results are separate sections, each with its own week picker", async () => {
  render(
    <NflGames
      games={[
        ...games,
        {
          ...games[1],
          id: "future",
          week: 2,
          completed: false,
          homeScore: null,
          awayScore: null,
          date: "2027-01-01T18:00:00Z",
        },
      ]}
      teams={[home, away]}
      asOfDate="2026-10-01"
    />,
  );
  names([
    "Previous upcoming week",
    "Upcoming week",
    "Next upcoming week",
    "Previous results week",
    "Results week",
    "Next results week",
  ]);
  // Week 2 is in both: its unplayed game under Upcoming, its final under Results.
  const upcoming = within(screen.getByRole("region", { name: "Upcoming" }));
  expect(upcoming.getByRole("combobox", { name: "Upcoming week" }).textContent).toContain("Week 2");
  expect(upcoming.getByRole("status").textContent).toBe("1 game");
  expect(upcoming.getAllByRole("link").length).toBe(1);
  expect(upcoming.getByRole("link").getAttribute("aria-label")).toMatch(/scheduled .*6:00 PM UTC/);
  expect(
    upcoming.getByRole<HTMLButtonElement>("button", { name: "Next upcoming week" }).disabled,
  ).toBe(true);
  const results = within(screen.getByRole("region", { name: "Results" }));
  const user = userEvent.setup();
  const week = results.getByRole("combobox", { name: "Results week" });
  // The latest result opens first; its playoff week is named for its round.
  expect(week.textContent).toContain("Wild Card");
  const before = week.textContent;
  act(() => week.focus());
  await user.keyboard("{Enter}{ArrowUp}{Enter}");
  expect(document.activeElement).toBe(week);
  expect(week.textContent).not.toBe(before);
  await change("Results week", "setValue", ["Preseason 1"]);
  expect(week.textContent).toContain("Preseason 1");
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "Previous results week" }).disabled,
  ).toBe(true);
  await user.click(screen.getByRole("button", { name: "Next results week" }));
  expect(week.textContent).toContain("Week 2");
  expect(location.search).toContain("week=REG-2");
  expect(location.search).not.toContain("upcoming=");
  expect(results.getAllByRole("link").length).toBe(1);
  expect(results.getByRole("link").getAttribute("aria-label")).toMatch(/^Final: /);
  // A game of a past date that was never played has no result, and says so.
  await change("Results week", "setValue", ["Week 6"]);
  expect(results.getByRole("link").getAttribute("aria-label")).not.toMatch(/scheduled/);
});

test("a club's games to come are apart from its results, and playoff games name their round", () => {
  const next = {
    ...games[1],
    id: "future",
    week: 8,
    seasonType: "POST" as const,
    completed: false,
    homeScore: null,
    awayScore: null,
    date: "2027-01-17T18:00:00Z",
  };
  const profile = { ...teamProfile, games: [...teamProfile.games, next] };
  render(
    <NflTeamProfile
      profile={profile}
      teams={[home, away]}
      seasons={[2026, 2025]}
      asOfDate="2026-10-01"
      context={teamSeason(profile, [home, away], profile.games)}
    />,
  );
  const upcoming = within(screen.getByRole("region", { name: "Upcoming" }));
  expect(upcoming.getByText("1 game")).toBeTruthy();
  expect(upcoming.getByText("Sun, Jan 17")).toBeTruthy();
  expect(upcoming.getByText("6:00 PM UTC")).toBeTruthy();
  expect(upcoming.getByTitle("Playoffs: Divisional").textContent).toBe("DIV");
  expect(
    upcoming.getByRole("link", { name: "Jan 17, 2027, game details" }).getAttribute("href"),
  ).toBe("/nfl/games/future");
  const results = within(screen.getByRole("region", { name: "Results" }));
  expect(results.queryByText("Sun, Jan 17")).toBeNull();
  expect(results.getByTitle("Playoffs: Wild Card").textContent).toBe("WC");
  // A game with a missing score, and an unplayed one of a past date, stay
  // with the results in schedule order, without one.
  expect(results.getAllByText("No result").length).toBe(2);
  expect(results.getAllByRole("listitem").length).toBe(games.length);
  expect(results.getByRole("link", { name: "Playoff bracket" }).getAttribute("href")).toBe(
    "/nfl/games?season=2026#playoffs",
  );
});

test("chart statistics are named choices for agents", async () => {
  render(
    <MetricChart
      label="Career"
      series={[
        {
          key: "yards",
          label: "Passing yards",
          kind: "count",
          points: [{ label: "2026", value: 300 }],
        },
        {
          key: "tds",
          label: "Touchdowns",
          kind: "count",
          points: [{ label: "2026", value: 5 }],
        },
      ]}
    />,
  );
  names(["Career statistic"]);
  await change("Career statistic", "setValue", ["Touchdowns"]);
  expect(screen.getByRole("combobox", { name: "Career statistic" }).textContent).toContain(
    "Touchdowns",
  );
});

test("the roster filter is one radio group that narrows the tables", async () => {
  render(
    <TeamRoster
      teamName="TEST Home Club"
      season={2026}
      players={[player, { ...player, id: "99010", name: "TEST Kicker", position: "K" }]}
    />,
  );
  names(["Position group"]);
  expect(screen.getByRole("region", { name: "TEST Home Club Kickers" })).toBeTruthy();
  await change("Position group", "setValue", ["QB"]);
  expect(screen.queryByRole("region", { name: "TEST Home Club Kickers" })).toBeNull();
  expect(screen.getByRole("region", { name: "TEST Home Club Quarterbacks" })).toBeTruthy();
  expect(screen.getByRole("radio", { name: "QB" }).getAttribute("aria-checked")).toBe("true");
});

test("required questions reject an empty submit without requesting statistics", async () => {
  const fetcher = vi.fn();
  stubGlobal("fetch", fetcher);
  render(<NflQuestion season={2026} />);
  const input = screen.getByLabelText<HTMLInputElement>("Your football question");
  expect(input.validity.valueMissing).toBe(true);
  const user = userEvent.setup();
  await user.click(input);
  await user.keyboard("{Enter}");
  expect(fetcher).not.toHaveBeenCalled();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: /^Ask$/ }).disabled).toBe(true);
});

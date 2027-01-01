import { playerRanks } from "../../src/lib/football/spider";
import { describe, expect, test } from "vite-plus/test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  advancedMetrics,
  orderMetrics,
  orderPlayers,
  splitGames,
  defaultGameWeeks,
} from "../../src/components/nfl-order";
import { NflGameProfile } from "../../src/components/nfl-game-profile";
import { NflPlayerProfile } from "../../src/components/nfl-player-profile";
import { NflGames } from "../../src/components/nfl-games";
import { MetricChart } from "../../src/components/nfl/metric-chart";
import {
  gameProfile,
  playerProfile,
  player,
  home,
  away,
  metric,
  games,
} from "../fixtures/ui/football";

describe("relevant, complete football exploration", () => {
  test("future-only seasons open the schedule without presenting unplayed scores", () => {
    const html = renderToStaticMarkup(
      h(NflGames, {
        games: [
          {
            ...games[0],
            seasonType: "REG",
            completed: false,
            date: "2027-09-10T17:00:00Z",
            homeScore: null,
            awayScore: null,
          },
        ],
        teams: [home, away],
        asOfDate: "2027-08-01",
      }),
    );
    expect(html).toMatch(
      /aria-label="TEST Away Club at TEST Home Club, scheduled [^"]*5:00 PM UTC"/,
    );
    expect(html).toContain("Week 1");
    expect(html).toContain('aria-label="Next upcoming week"');
    expect(html).not.toContain("Results");
    expect(html).not.toContain("unavailable");
    expect(html).not.toContain("Final");
  });

  test("week choices distinguish season phases and completed games retain zero and missing scores", () => {
    const html = renderToStaticMarkup(
      h(NflGames, {
        games: [
          {
            ...games[0],
            seasonType: "PRE",
            week: 1,
            date: "2026-08-10",
            completed: true,
          },
          {
            ...games[1],
            seasonType: "REG",
            week: 1,
            date: "2026-09-10",
            completed: true,
            awayScore: 0,
            homeScore: null,
          },
        ],
        teams: [home, away],
        asOfDate: "2026-10-01",
      }),
    );
    expect(html).toContain('role="combobox"');
    expect(html).toContain("Week 1");
    expect(html).toContain('aria-label="Final: TEST Away Club 0, TEST Home Club unavailable"');
    expect(html).toContain('aria-label="Previous results week"');
    // Nothing is left to play, so there is no upcoming section.
    expect(html).not.toContain("Upcoming");
  });

  test("completed matchup links announce both scores to keyboard screen-reader users", () => {
    const html = renderToStaticMarkup(
      h(NflGames, {
        games: [{ ...games[1], completed: true, awayScore: 17, homeScore: 24 }],
        teams: [home, away],
        asOfDate: "2026-10-01",
      }),
    );
    expect(html).toContain('aria-label="Final: TEST Away Club 17, TEST Home Club 24"');
  });

  test("game status and chronology separate future schedules, final results, and missing historical results", () => {
    const rows = [
      {
        ...games[0],
        id: "future-late",
        date: "2026-12-12",
        completed: false,
        homeScore: null,
        awayScore: null,
      },
      {
        ...games[0],
        id: "old-unresolved",
        date: "2026-09-01",
        completed: false,
        homeScore: 7,
      },
      { ...games[0], id: "final-old", date: "2026-09-20", completed: true },
      { ...games[0], id: "future-soon", date: "2026-11-02", completed: false },
      { ...games[0], id: "final-recent", date: "2026-10-29", completed: true },
    ];
    const before = JSON.stringify(rows);
    const result = splitGames(rows, "2026-10-31");
    expect(result.upcoming.map((game) => game.id)).toEqual(["future-soon", "future-late"]);
    expect(result.previous.map((game) => game.id)).toEqual(["final-recent", "final-old"]);
    expect(result.unresolved.map((game) => game.id)).toEqual(["old-unresolved"]);
    expect(JSON.stringify(rows)).toBe(before);
  });

  test("weekly defaults follow game dates across season phases and retain remaining current-week fixtures", () => {
    const rows = [
      {
        ...games[0],
        week: 18,
        seasonType: "REG",
        date: "2027-01-03",
        completed: true,
      },
      {
        ...games[0],
        week: 1,
        seasonType: "POST",
        date: "2027-01-09",
        completed: true,
      },
      {
        ...games[0],
        week: 1,
        seasonType: "POST",
        date: "2027-01-10",
        completed: false,
      },
      {
        ...games[0],
        week: 2,
        seasonType: "POST",
        date: "2027-01-17",
        completed: false,
      },
    ];
    expect(defaultGameWeeks(rows, "2027-01-10")).toEqual({
      scores: { type: "POST", week: "1" },
      schedule: { type: "POST", week: "1" },
    });
    expect(defaultGameWeeks(rows, "2027-01-11").schedule).toEqual({
      type: "POST",
      week: "2",
    });
    expect(defaultGameWeeks(rows.slice(0, 1), "2027-01-06")).toEqual({
      scores: { type: "REG", week: "18" },
      schedule: { type: "", week: "" },
    });
    expect(defaultGameWeeks([], "2027-01-10")).toEqual({
      scores: { type: "", week: "" },
      schedule: { type: "", week: "" },
    });
  });

  test("advanced role metrics preserve units and distinguish after-contact from after-catch", () => {
    const rows = [
      {
        ...metric("pfr_rushing_ybc", 100, "pfr_rushing"),
        label: "Yards before contact",
      },
      {
        ...metric("pfr_receiving_yac", 120, "pfr_receiving"),
        label: "Receiving yards after catch",
      },
      {
        ...metric("pfr_rushing_yac", 450, "pfr_rushing"),
        label: "Rushing yards after contact",
      },
      {
        ...metric("ngs_passing_avg_time_to_throw", 2.731, "ngs_passing"),
        label: "Time to throw (seconds)",
      },
      {
        ...metric("pfr_rushing_yac_att", 2.457, "pfr_rushing"),
        label: "Yards after contact per attempt",
      },
      metric("pfr_rushing_brk_tkl", 0, "pfr_rushing"),
      metric("pfr_rushing_unknown", null, "pfr_rushing"),
    ];
    const running = advancedMetrics(rows, "RB");
    expect(running[0].key).toBe("pfr_rushing_yac");
    expect(running.map((value) => value.key)).not.toContain("ngs_passing_avg_time_to_throw");
    expect(running.map((value) => value.key)).toContain("pfr_rushing_brk_tkl");
    const profile = {
      ...playerProfile,
      player: { ...player, position: "RB" },
      metrics: rows,
    };
    const html = renderToStaticMarkup(h(NflPlayerProfile, { profile, teams: [home, away] }));
    expect(html.indexOf("Advanced statistics")).toBeLessThan(html.lastIndexOf("Game log"));
    // One season view: the five-game chart and table duplicated the season log.
    expect(html).not.toContain("Recent games");
    expect(html).not.toContain("Recent appearances");
    expect(html).toContain("Rushing yards after contact");
    expect(html).toContain("Receiving yards after catch");
    // Per-attempt averages use one decimal everywhere.
    expect(html).toContain("2.5");
    expect(html).not.toContain("2.46");
    expect(html).not.toContain("Time to throw");
    expect(html).not.toContain("Source notes");
  });

  test("a season with nobody to rank against shows its statistics without a percentile profile", () => {
    const passer = {
      ...player,
      position: "QB",
      summaryMetrics: [
        { ...metric("passingYards", 2666, "passing"), label: "Passing yards" },
        { ...metric("passingAttempts", 348, "passing"), label: "Passing attempts" },
      ],
    };
    const render = (players: number, distributions: Record<string, number[]>) =>
      renderToStaticMarkup(
        h(NflPlayerProfile, {
          profile: { ...playerProfile, player: passer, metrics: passer.summaryMetrics },
          teams: [home, away],
          peers: playerRanks(passer.summaryMetrics, {
            group: "QB",
            season: passer.season,
            players,
            distributions,
          }),
        }),
      );
    // A season filled from a career record alone has no ranked peers.
    const alone = render(0, {});
    expect(alone).toContain("2,666");
    expect(alone).not.toContain("Percentile");
    const ranked = render(3, { passingYards: [1000, 2000, 3000] });
    expect(ranked).toContain("Percentile vs 3 quarterbacks");
  });

  test("game details include non-scoring plays and every player's box score without a browser fetch", () => {
    const html = renderToStaticMarkup(
      h(NflGameProfile, {
        profile: {
          ...gameProfile,
          playerStats: gameProfile.playerStats.map((row) => ({
            ...row,
            metrics: row.metrics.map((value) =>
              value.key === "yards" ? { ...value, key: "passingYards" } : value,
            ),
          })),
          plays: [
            {
              id: "1",
              period: 1,
              clock: "14:40",
              text: "Ordinary rush for five yards.",
              scoringPlay: false,
            },
            {
              id: "2",
              period: 2,
              clock: "01:23",
              text: "Touchdown pass.",
              scoringPlay: true,
            },
          ],
        },
      }),
    );
    expect(html).toContain('id="play-by-play"');
    expect(html).toContain("Ordinary rush for five yards.");
    expect(html).toContain("Quarter 1");
    expect(html).toContain("Quarter 2");
    expect(html).toContain('id="player-box-score"');
    expect(html).toContain("TEST Quarterback");
    expect(html).not.toContain("Source notes");
  });

  test("single-metric charts show the chart without a one-item menu", () => {
    const html = renderToStaticMarkup(
      h(MetricChart, {
        label: "Only metric",
        series: [
          {
            key: "yards",
            label: "Yards",
            kind: "count",
            points: [{ label: "W1", value: 1 }],
          },
        ],
      }),
    );
    expect(html).not.toContain('role="combobox"');
    expect(html).not.toContain("No values to chart");
  });

  test("the game log marks preseason and playoff games; totals stay regular season", () => {
    const html = renderToStaticMarkup(
      h(NflPlayerProfile, {
        profile: {
          ...playerProfile,
          metrics: [metric("passingYards", 335, "passing")],
          gameStats: playerProfile.gameStats.map((row) => ({
            ...row,
            metrics: row.metrics.map((value) =>
              value.key === "yards" ? { ...value, key: "passingYards" } : value,
            ),
          })),
        },
        teams: [home, away],
      }),
    );
    expect(html).toContain('title="Preseason"');
    expect(html).toContain('title="Playoffs"');
    expect(html).toContain('aria-label="Passing, 2026 regular season"');
    // Unscored and unfinished games have no outcome, never a loss.
    expect(html.match(/title="Win"/g)).toHaveLength(4);
    expect(html.match(/title="Loss"/g)).toHaveLength(1);
    expect(html).not.toContain('title="Tie"');
    expect(html).toContain(">335<");
    expect(html).toContain("Career");
  });

  test("familiar metrics and contributing players precede obscure fields and backups without mutating input", () => {
    const rows = [
      metric("obscure", 1),
      metric("passingYards", 0),
      metric("passingTouchdowns", 1),
      metric("missing", null),
    ];
    expect(orderMetrics(rows).map((value) => value.key)).toEqual([
      "passingYards",
      "passingTouchdowns",
      "obscure",
      "missing",
    ]);
    expect(rows[0].key).toBe("obscure");
    const players = [
      { ...player, id: "backup", passingYards: null },
      { ...player, id: "starter", passingYards: 1500 },
      { ...player, id: "receiver", position: "WR", receivingYards: 1700 },
    ];
    expect(orderPlayers(players).map((value) => value.id)).toEqual([
      "starter",
      "backup",
      "receiver",
    ]);
    expect(players[0].id).toBe("backup");
  });
});

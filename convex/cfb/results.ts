/** A night's results, written into the season that is already published.
 *
 * A refresh replaces the whole season: every team, player, game and box score.
 * That is the right price once a day, and far too much for the handful of
 * documents a final score changes. Through the night the scores check (see
 * ./ingest) therefore completes the stored documents in place: the game, the
 * schedule and records of the two teams, and the standings and week counts of
 * the overview. Player statistics, box scores and leaders wait for the next
 * refresh, which rebuilds the season from its sources and replaces all of this.
 *
 * Until then two things stay as that refresh left them: which games count
 * toward a conference record, and the rankings.
 *
 * Pure: no I/O and no clock. */
import { compareStandings, gameResult, standingOf, teamRecords } from "./model";
import type { CfbGameDoc, CfbOverviewDoc, CfbTeamDoc } from "./schema";
import type { FinalScore } from "./scoreboard";

/** The stored game with the result a final reports. Null when the game already
 * has a result, which only a refresh replaces, or when the final names other
 * teams than the game does. */
export function completeGame<T extends CfbGameDoc>(game: T, final: FinalScore): T | null {
  if (game.completed && game.home.points !== null && game.away.points !== null) return null;
  const points = new Map([
    [final.homeId, final.homePoints],
    [final.awayId, final.awayPoints],
  ]);
  const home = points.get(game.home.teamId);
  const away = points.get(game.away.teamId);
  if (points.size !== 2 || home === undefined || away === undefined) return null;
  return {
    ...game,
    completed: true,
    home: { ...game.home, points: home },
    away: { ...game.away, points: away },
  };
}

/** One team after a game of its schedule ended: the schedule line, and the
 * records and points that follow from the schedule. */
export function completeSchedule<T extends CfbTeamDoc>(team: T, game: CfbGameDoc): T {
  const [own, other] =
    game.home.teamId === team.teamId ? [game.home, game.away] : [game.away, game.home];
  const schedule = team.schedule.map((line) =>
    line.gameId !== game.gameId
      ? line
      : {
          ...line,
          completed: true,
          pointsFor: own.points,
          pointsAgainst: other.points,
          result: gameResult(own.points, other.points, true),
        },
  );
  return { ...team, schedule, ...teamRecords(schedule) };
}

/** The overview after `games` ended. `teams` are the teams of those games as
 * `completeSchedule` left them; each takes its new line in its conference,
 * which is put back in order. */
export function completeOverview(
  overview: CfbOverviewDoc,
  games: readonly { before: CfbGameDoc; after: CfbGameDoc }[],
  teams: readonly CfbTeamDoc[],
): CfbOverviewDoc {
  const weeks = overview.weeks?.map((week) => ({
    ...week,
    completed:
      week.completed +
      games.filter(
        ({ before }) =>
          !before.completed && before.seasonType === week.seasonType && before.week === week.week,
      ).length,
  }));
  const byId = new Map(teams.map((team) => [team.teamId, team]));
  const standings = (subdivision: "fbs" | "fcs") =>
    overview[subdivision].map((conference) => {
      if (!conference.teams.some((line) => byId.get(line.teamId)?.subdivision === subdivision))
        return conference;
      return {
        ...conference,
        teams: conference.teams
          .map((line) => {
            const team = byId.get(line.teamId);
            return team?.subdivision === subdivision ? standingOf(team) : line;
          })
          .sort(compareStandings),
      };
    });
  return {
    ...overview,
    ...(weeks ? { weeks } : {}),
    fbs: standings("fbs"),
    fcs: standings("fcs"),
    fbsGames:
      overview.fbsGames +
      games.filter(
        ({ after }) => after.home.subdivision === "fbs" || after.away.subdivision === "fbs",
      ).length,
  };
}

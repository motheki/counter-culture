import type { NflGame } from "@/lib/nfl-types";
import { defaultGameWeeks, splitGames } from "@/components/nfl-order";
import { gameWeekLabel } from "@/components/nfl-ui";
export { ScoreTiles } from "@/components/nfl/score-tiles";

export function latestResults(games: NflGame[], asOfDate: string) {
  const { scores } = defaultGameWeeks(games, asOfDate);
  const week = games
    .filter(
      (game) =>
        game.completed && game.seasonType === scores.type && String(game.week) === scores.week,
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  return {
    label: scores.week ? gameWeekLabel(scores.type, Number(scores.week)) : null,
    games: week,
  };
}

export function nextGames(games: NflGame[], asOfDate: string) {
  const { schedule } = defaultGameWeeks(games, asOfDate);
  const week = splitGames(games, asOfDate).upcoming.filter(
    (game) => game.seasonType === schedule.type && String(game.week) === schedule.week,
  );
  return {
    label: schedule.week ? gameWeekLabel(schedule.type, Number(schedule.week)) : null,
    games: week,
  };
}

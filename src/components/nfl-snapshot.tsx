import type { NflGame } from "@/lib/nfl-types";
import { defaultGameWeeks, splitGames } from "@/components/nfl-order";
import { nflPlayoffRounds } from "@/components/nfl/playoffs";
import { gameWeekLabel } from "@/components/nfl-ui";

function label(games: NflGame[], { type, week }: { type: string; week: string }) {
  if (!week) return null;
  const round = type === "POST" ? nflPlayoffRounds(games)?.get(Number(week)) : undefined;
  return round?.label ?? gameWeekLabel(type, Number(week));
}

export function latestResults(games: NflGame[], asOfDate: string) {
  const { scores } = defaultGameWeeks(games, asOfDate);
  const week = games
    .filter(
      (game) =>
        game.completed && game.seasonType === scores.type && String(game.week) === scores.week,
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  return {
    label: label(games, scores),
    games: week,
  };
}

export function nextGames(games: NflGame[], asOfDate: string) {
  const { schedule } = defaultGameWeeks(games, asOfDate);
  const week = splitGames(games, asOfDate).upcoming.filter(
    (game) => game.seasonType === schedule.type && String(game.week) === schedule.week,
  );
  return {
    label: label(games, schedule),
    games: week,
  };
}

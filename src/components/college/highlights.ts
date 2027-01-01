import type { CfbLeaders, CfbOverview, CfbScoreboard } from "@/lib/cfb-types";
import { featuredOrder } from "./score-tiles";

const HEADLINES = ["passYds", "rushYds", "recYds", "tackles", "sacks", "defInt"];

/** Keep the totals for links, but send only the rows shown on the overview. */
export function highlights(
  { season, seasons, fbsBoxScoreGames, fbsGames, poll, fbs }: CfbOverview,
  scoreboard: CfbScoreboard | null,
  leaders: CfbLeaders | null,
) {
  return {
    overview: {
      season,
      seasons,
      fbsBoxScoreGames,
      fbsGames,
      poll,
      fbs: fbs.map(({ name, teams }) => ({ name, total: teams.length, teams: teams.slice(0, 5) })),
    },
    scoreboard: scoreboard && {
      week: scoreboard.week,
      seasonType: scoreboard.seasonType,
      games: featuredOrder(scoreboard.games).slice(0, 10),
      total: scoreboard.games.length,
      hasFinal: scoreboard.games.some((game) => game.completed),
    },
    boards: HEADLINES.flatMap(
      (key) => leaders?.categories.filter((category) => category.key === key) ?? [],
    ).map((category) => ({ ...category, rows: category.rows.slice(0, 5) })),
  };
}

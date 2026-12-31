import { defineHandler, defineHead, type InferProps } from "void";
import { getNflHeadlineBoards } from "@/components/nfl/leaders-source";
import { divisionStandings } from "@/components/nfl/standings";
import { nflBracket } from "@/components/nfl/playoffs";
import { latestResults, nextGames } from "@/components/nfl-snapshot";
import { currentFootballSeason } from "@/lib/football/cache-policy";
import { directoryData } from "@/lib/page-data";

export const head = defineHead(() => ({ title: "NFL" }));

export const loader = defineHandler(async (c) => {
  const data = await directoryData(c);
  if ("unavailable" in data) return data;
  if (!data.directory) return { overview: null };
  const { games, teams, season, seasons } = data.directory;
  const results = latestResults(games, data.today);
  const current = season === currentFootballSeason(new Date(data.today));
  return {
    overview: {
      season,
      seasons,
      tables: divisionStandings(teams, games),
      bracket: nflBracket(games, teams, current),
      shown: results.games.length ? results : nextGames(games, data.today),
      hasResults: results.games.length > 0,
      boards: await getNflHeadlineBoards(season),
    },
  };
});
export type Props = InferProps<typeof loader>;

import type { NflGame, NflTeam, TeamProfile } from "@/lib/nfl-types";
import { standings } from "./standings";
import { nflByes, nflPlayoffRounds } from "./playoffs";

/** Only the selected club's row and playoff context travel with its profile. */
export function teamSeason(
  profile: Pick<TeamProfile, "team" | "games" | "season">,
  teams: NflTeam[],
  leagueGames?: NflGame[],
) {
  const { team, games, season } = profile;
  const table = standings(teams.length ? teams : [team], leagueGames ?? games);
  const divisionSize =
    leagueGames && team.division ? teams.filter((row) => row.division === team.division).length : 0;
  const rounds = leagueGames || season >= 1999 ? nflPlayoffRounds(leagueGames ?? games) : null;
  return {
    standing: table.get(team.id),
    divisionSize,
    rounds: rounds ? [...rounds] : null,
    bye:
      !!rounds?.size &&
      !!leagueGames &&
      nflByes(leagueGames, teams).some((row) => row.id === team.id),
  };
}

import { NflTeamProfile } from "@/components/nfl-team-profile";
import { NflUnavailable } from "@/components/nfl-shared";
import type { Props } from "./[id].server";

export default function TeamPage(props: Props) {
  if ("unavailable" in props) return <NflUnavailable title="Team profile" />;
  const { profile } = props;
  return (
    <div data-testid="team-content">
      <NflTeamProfile
        profile={profile}
        teams={props.teams}
        asOfDate={props.asOfDate}
        seasons={profile.seasons ?? [profile.season]}
        leagueGames={props.leagueGames}
        chart={props.chart}
      />
    </div>
  );
}

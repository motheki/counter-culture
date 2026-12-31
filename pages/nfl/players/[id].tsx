import { NflPlayerProfile } from "@/components/nfl-player-profile";
import { NflUnavailable } from "@/components/nfl-shared";
import type { Props } from "./[id].server";

export default function PlayerPage(props: Props) {
  if ("unavailable" in props) return <NflUnavailable title="Player profile" />;
  const { profile } = props;
  return (
    <div data-testid="player-content">
      <NflPlayerProfile
        profile={profile}
        teams={props.teams}
        asOfDate={props.asOfDate}
        peers={props.peers}
        chart={props.chart}
      />
    </div>
  );
}

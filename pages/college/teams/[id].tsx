import { CfbTeamProfile } from "@/components/cfb-team-profile";
import { CfbUnavailable } from "@/components/cfb-shared";
import { TeamRecruiting } from "@/components/college/recruiting";
import type { Props } from "./[id].server";

export default function CollegeTeamPage(props: Props) {
  if ("unavailable" in props) return <CfbUnavailable title="Team profile" />;
  const { profile, recruiting } = props;
  const panel = recruiting && (
    <TeamRecruiting {...recruiting} teamName={profile.team.name} season={profile.season} />
  );
  return (
    <div data-testid="cfb-team-content">
      <CfbTeamProfile
        profile={profile}
        recruiting={panel ?? undefined}
        asOfDate={props.asOfDate}
        chart={props.chart}
      />
    </div>
  );
}

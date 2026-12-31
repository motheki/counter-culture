import { CfbLeadersPage } from "@/components/cfb-leaders";
import { CfbNoSeason } from "@/components/cfb-empty";
import { CfbUnavailable } from "@/components/cfb-shared";
import type { Props } from "./leaders.server";

const title = "Leaders";

export default function CollegeLeadersPage(props: Props) {
  if ("unavailable" in props) return <CfbUnavailable title="Leaders" />;
  const { season, leaders, seasons } = props;
  if (!leaders)
    return (
      <CfbNoSeason title={title} pathname="/college/leaders" seasons={seasons} requested={season} />
    );
  return (
    <div data-testid="cfb-leaders-content">
      <CfbLeadersPage leaders={leaders} />
    </div>
  );
}

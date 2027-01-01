import { CfbLanding } from "@/components/cfb-landing";
import { CfbNoSeason } from "@/components/cfb-empty";
import { CfbUnavailable } from "@/components/cfb-shared";
import type { Props } from "./index.server";

const title = "College football";

export default function CollegePage(props: Props) {
  if ("unavailable" in props) return <CfbUnavailable title="College football" />;
  const { season, data, bracket, seasons, failed } = props;
  if (!data)
    return <CfbNoSeason title={title} pathname="/college" seasons={seasons} requested={season} />;
  return (
    <div data-testid="cfb-content">
      <CfbLanding {...data} bracket={bracket} unavailable={failed} />
    </div>
  );
}

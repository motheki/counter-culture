import { PageHeader } from "@/components/layout/page-header";
import { SectionBar } from "@/components/layout/section-bar";
import { SeasonPicker } from "@/components/season-picker";
import { Panel } from "@/components/nfl/panel";
import { CfbEmpty, CfbUnavailable } from "@/components/cfb-shared";
import { ProspectTable, RecruitingClassTable } from "@/components/college/recruiting";
import type { Props } from "./recruiting.server";

const title = "Recruiting";

export default function CollegeRecruitingPage(props: Props) {
  if ("unavailable" in props) return <CfbUnavailable title="Recruiting" />;
  const { recruiting, season } = props;
  if (!recruiting) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title={title} />
        <CfbEmpty>No recruiting classes published yet</CfbEmpty>
      </div>
    );
  }
  return (
    <div data-testid="cfb-recruiting-content" className="flex flex-col gap-4">
      <PageHeader
        title={title}
        meta={<span>Class of {recruiting.year}</span>}
        actions={
          <SeasonPicker
            pathname="/college/recruiting"
            seasons={recruiting.years}
            selected={recruiting.year}
            label="Class"
            param="year"
          />
        }
      />
      <SectionBar
        label="Recruiting sections"
        sections={[
          { id: "team-rankings", label: "Team rankings" },
          { id: "prospects", label: "Top prospects" },
        ]}
      />
      <Panel
        id="team-rankings"
        title="Team rankings"
        meta={`Class of ${recruiting.year}`}
        info="Team recruiting class rankings. Score weighs every commit's rating; Avg is the average prospect rating."
        infoLabel="About team rankings"
      >
        <RecruitingClassTable teams={recruiting.teams} year={recruiting.year} season={season} />
      </Panel>
      <Panel
        id="prospects"
        title="Top prospects"
        meta={`Class of ${recruiting.year}`}
        info="Consensus rankings, which combine the major recruiting services."
        infoLabel="About prospect rankings"
      >
        <ProspectTable prospects={recruiting.prospects} year={recruiting.year} season={season} />
      </Panel>
    </div>
  );
}

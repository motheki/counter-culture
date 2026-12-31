import { DivisionGrid } from "@/components/nfl/division-grid";
import { PageHeader } from "@/components/layout/page-header";
import { SeasonPicker } from "@/components/season-picker";
import { InfoTip } from "@/components/layout/info-tip";
import { NoData, NflUnavailable } from "@/components/nfl-shared";
import type { Props } from "./index.server";

export default function TeamsPage(props: Props) {
  if ("unavailable" in props) return <NflUnavailable title="Teams" />;
  const { directory: d } = props;
  if (!d)
    return (
      <>
        <PageHeader title="Teams" />
        <NoData title="No season data available" detail="Try another season." />
      </>
    );
  return (
    <div data-testid="teams-content">
      <div className="flex flex-col gap-4">
        <PageHeader
          title="Teams"
          meta={
            <>
              <span>{d.season} regular season</span>
              <InfoTip label="About the standings">
                Ordered by win percentage, then point differential; not the NFL&apos;s full
                tiebreaking procedure. Completed regular-season games only.
              </InfoTip>
            </>
          }
          actions={<SeasonPicker pathname="/nfl/teams" selected={d.season} seasons={d.seasons} />}
        />
        {d.tables.length ? (
          <DivisionGrid tables={d.tables} season={d.season} />
        ) : (
          <NoData title="No teams found" detail="Try another season." />
        )}
      </div>
    </div>
  );
}

import { CfbNoSeason } from "@/components/cfb-empty";
import { CfbNote, CfbUnavailable } from "@/components/cfb-shared";
import { PageHeader } from "@/components/layout/page-header";
import { SeasonPicker } from "@/components/season-picker";
import { ViewSwitch } from "@/components/data/view-switch";
import { ConferenceGrid } from "@/components/college/conference-grid";
import type { CfbConference } from "@/lib/cfb-types";
import type { Props } from "./index.server";

const title = "Teams";
const count = (conferences: CfbConference[]) =>
  conferences.reduce((total, conference) => total + conference.teams.length, 0);

export default function CollegeTeamsPage(props: Props) {
  if ("unavailable" in props) return <CfbUnavailable title="Teams" />;
  const { season, directory, seasons, division } = props;
  if (!directory)
    return (
      <CfbNoSeason title={title} pathname="/college/teams" seasons={seasons} requested={season} />
    );
  const views = [
    {
      id: "fbs",
      name: "FBS",
      title: "Football Bowl Subdivision",
      conferences: directory.fbs,
    },
    {
      id: "fcs",
      name: "FCS",
      title: "Football Championship Subdivision",
      conferences: directory.fcs,
    },
  ].filter((view) => view.conferences.length > 0);
  return (
    <div data-testid="cfb-teams-content" className="flex flex-col gap-4">
      <PageHeader
        title={title}
        meta={
          <span>
            {directory.season} season · {count(directory.fbs) + count(directory.fcs)} Division I
            teams
          </span>
        }
        actions={
          <SeasonPicker
            pathname="/college/teams"
            selected={directory.season}
            seasons={directory.seasons}
          />
        }
      />
      <ViewSwitch
        label="Subdivision"
        param="division"
        defaultView={division === "fcs" && directory.fcs.length ? "fcs" : "fbs"}
        views={views.map((view) => ({
          id: view.id,
          title: view.title,
          label: (
            <>
              {view.name}
              <span className="text-xs text-muted-foreground tabular-nums">
                {count(view.conferences)}
              </span>
            </>
          ),
          content: <ConferenceGrid conferences={view.conferences} season={directory.season} />,
        }))}
      />
      <CfbNote>
        Standings order by conference record, then overall record. Conference records exclude
        championship games; overall records include bowls and playoffs. FCS teams have records and
        schedules; rosters and player statistics cover FBS programs.
      </CfbNote>
    </div>
  );
}

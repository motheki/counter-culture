import { CfbNoSeason } from "@/components/cfb-empty";
import { CfbPlayersTable, CfbSearchResults } from "@/components/cfb-search";
import { CfbPlayerFilters } from "@/components/college/player-filters";
import { CfbNote, CfbUnavailable } from "@/components/cfb-shared";
import { PageHeader } from "@/components/layout/page-header";
import { type CfbGroup } from "@/lib/cfb/metrics";
import type { Props } from "./index.server";

const title = "Players";

/** Groups that only exist for seasons without roster positions are offered when used. */
const LISTED: CfbGroup[] = ["QB", "RB", "WR", "TE", "DL", "LB", "DB", "K", "P"];

export default function CollegePlayersPage(props: Props) {
  if ("unavailable" in props) return <CfbUnavailable title="Players" />;
  const { requested, directory, listing, search, seasons, q, group, team } = props;
  if (!directory)
    return (
      <CfbNoSeason
        title={title}
        pathname="/college/players"
        seasons={seasons}
        requested={requested}
      />
    );
  const season = directory.season;
  const fbs = directory.fbs.flatMap((conference) => conference.teams);
  const teams = new Map(
    fbs.map((entry) => [entry.teamId, { abbreviation: entry.abbreviation, logo: entry.logo }]),
  );
  const groups = [...LISTED, ...(group && !LISTED.includes(group as CfbGroup) ? [group] : [])];
  return (
    <div data-testid="cfb-players-content" className="flex flex-col gap-4">
      <PageHeader title={title} meta={<span>{season} season · FBS</span>} />
      <CfbPlayerFilters
        season={season}
        seasons={directory.seasons}
        group={group}
        team={teams.has(team) ? team : ""}
        groups={groups.map((value) => ({ value, label: value }))}
        teams={[...fbs]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((entry) => ({ value: entry.teamId, label: entry.name }))}
      />
      {search ? (
        <CfbSearchResults result={search} query={q} />
      ) : listing ? (
        <CfbPlayersTable
          players={listing.players}
          season={season}
          group={group}
          page={listing.page}
          hasMore={listing.hasMore}
          teams={teams}
          params={{ group, team }}
        />
      ) : null}
      <CfbNote>
        Player statistics cover FBS programs. GP counts games in which the player has a box-score
        line.
      </CfbNote>
    </div>
  );
}

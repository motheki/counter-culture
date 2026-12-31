import { NflExplorer } from "@/components/nfl-explorer";
import { NflUnavailable, NoData } from "@/components/nfl-shared";
import { PageHeader } from "@/components/layout/page-header";
import type { Props } from "./index.server";

export default function NflPlayersPage(props: Props) {
  if ("unavailable" in props) return <NflUnavailable title="Players" />;
  const { initial, q, position, team, season, seasons, teams } = props;
  return (
    <div data-testid="nfl-shell" className="flex flex-col gap-4">
      <PageHeader title="Players" />
      {!initial || season === undefined ? (
        <NoData
          title="No seasons available yet"
          detail="Players appear once a season is available."
        />
      ) : (
        <NflExplorer
          key={`${season}:${q}`}
          initial={initial}
          initialQuery={q}
          initialPosition={position}
          initialTeam={teams.some((item) => item.id === team) ? team : ""}
          season={season}
          seasons={seasons}
          teams={teams}
        />
      )}
    </div>
  );
}

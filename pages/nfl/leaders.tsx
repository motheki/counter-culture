import { Suspense } from "react";
import { NflUnavailable, NoData } from "@/components/nfl-shared";
import { NflQuestion } from "@/components/nfl-question";
import { PageHeader } from "@/components/layout/page-header";
import { SeasonPicker } from "@/components/season-picker";
import { Skeleton } from "@/components/ui/skeleton";
import { BOARD_GRID, LeaderBoardCard, teamsByAbbreviation } from "@/components/nfl/leader-board";
import { LeaderTabs } from "@/components/nfl/leader-tabs";
import { use } from "react";
import type { Props } from "./leaders.server";

function Boards({ season, boards }: Pick<Extract<Props, { season: number }>, "season" | "boards">) {
  const [groups, teams] = use(boards);
  const byAbbreviation = teamsByAbbreviation(teams);
  if (groups.every((group) => group.boards.every((board) => !board.rows.length)))
    return <NoData title="No statistics yet" detail="Leaders appear once games are recorded." />;
  return (
    <LeaderTabs
      groups={groups.map((group) => ({
        id: group.id,
        label: group.label,
        content: (
          <div className={BOARD_GRID}>
            {group.boards.map((board) => (
              <LeaderBoardCard
                key={board.key}
                board={board}
                season={season}
                teams={byAbbreviation}
              />
            ))}
          </div>
        ),
      }))}
    />
  );
}

function BoardsSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-3">
      <Skeleton className="h-10 w-full max-w-lg" />
      <div className={BOARD_GRID}>
        {[1, 2, 3, 4].map((key) => (
          <Skeleton key={key} className="h-72" />
        ))}
      </div>
    </div>
  );
}

export default function NflLeadersPage(props: Props) {
  if ("unavailable" in props) return <NflUnavailable title="Leaders" />;
  if ("empty" in props)
    return (
      <NoData
        title="No seasons available yet"
        detail="Leaders appear once a season is available."
      />
    );
  const { season, seasons, boards } = props;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Leaders"
        meta={<span>{season} regular season</span>}
        actions={<SeasonPicker pathname="/nfl/leaders" selected={season} seasons={seasons} />}
      />
      <NflQuestion season={season} />
      <Suspense fallback={<BoardsSkeleton />}>
        <Boards boards={boards} season={season} />
      </Suspense>
    </div>
  );
}

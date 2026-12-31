import { Panel } from "@/components/nfl/panel";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { WinProbability } from "@/components/data/win-probability";
import { BettingLines, type InsightSide } from "@/components/betting-lines";
import { use } from "react";
import { useUpdatedWinProbability } from "@/components/data/use-updated-win-probability";
import type { PageInsights, WinProbabilityPoint } from "@/lib/insights-server";

const INSIGHT_GRID = "xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]";

type Props = {
  insights: Promise<PageInsights | null>;
  home: InsightSide;
  away: InsightSide;
};

const WIN_INFO = "The home team's chance to win after each play.";
const BETTING_INFO =
  "Pre-game lines. Spreads are shown for the favorite; open is the first posted line. For information only.";

function Empty({ children }: { children: string }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>;
}

function pregame(points: WinProbabilityPoint[], home: string, away: string) {
  const first = points[0];
  if (!first) return null;
  const chance = Math.round(first.home * 100);
  return chance >= 50 ? `Kickoff: ${home} ${chance}%` : `Kickoff: ${away} ${100 - chance}%`;
}

/** Win probability and betting lines for one game. Renders its own empty
 * states, so the section links always have a target. */
export function GameInsights({ insights: pending, home, away }: Props) {
  const insights = use(pending);
  // A different league or game gets its own state, even during client navigation.
  return <Panels key={insights?.checkUrl} insights={insights} home={home} away={away} />;
}

function Panels({
  insights,
  home,
  away,
}: Omit<Props, "insights"> & { insights: PageInsights | null }) {
  const updated = useUpdatedWinProbability(insights?.checkUrl);
  const data = insights?.data ?? null;
  const final = insights?.final ?? false;
  const points = updated?.length ? updated : (data?.winProbability ?? []);
  const lines = data?.lines ?? [];
  return (
    // One or two sportsbooks make a narrow table, so on wide screens the lines
    // sit beside the chart instead of stretching across the page.
    <div className={cn("grid min-w-0 gap-4", lines.length <= 2 && INSIGHT_GRID)}>
      <Panel
        id="win-probability"
        title="Win probability"
        meta={points.length ? pregame(points, home.abbreviation, away.abbreviation) : undefined}
        info={WIN_INFO}
        infoLabel="About win probability"
      >
        {points.length > 1 ? (
          <WinProbability points={points} home={home.abbreviation} away={away.abbreviation} />
        ) : insights?.checkUrl && !updated ? (
          <Skeleton className="h-80" aria-label="Loading win probability" />
        ) : (
          <Empty>
            {final ? "No win probability published for this game" : "Win probability after kickoff"}
          </Empty>
        )}
      </Panel>
      <Panel id="betting" title="Betting lines" info={BETTING_INFO} infoLabel="About betting lines">
        {lines.length ? (
          <BettingLines lines={lines} home={home} away={away} />
        ) : (
          <Empty>No betting lines published for this game</Empty>
        )}
      </Panel>
    </div>
  );
}

export function GameInsightsLoading() {
  return (
    <div className={cn("grid min-w-0 gap-4", INSIGHT_GRID)}>
      <Panel id="win-probability" title="Win probability">
        <Skeleton className="h-80" aria-label="Loading win probability" />
      </Panel>
      <Panel id="betting" title="Betting lines">
        <Skeleton className="h-24" aria-label="Loading betting lines" />
      </Panel>
    </div>
  );
}

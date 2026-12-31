import { NflUnavailable, NoData } from "@/components/nfl-shared";
import { PageHeader } from "@/components/layout/page-header";
import { Section } from "@/components/layout/section";
import { SeasonPicker } from "@/components/season-picker";
import { latestResults, nextGames, ScoreTiles } from "@/components/nfl-snapshot";
import { IntentLink as Link } from "@/components/intent-link";
import { nflHref } from "@/components/nfl-ui";
import { BOARD_GRID, LeaderBoardCard, teamsByAbbreviation } from "@/components/nfl/leader-board";
import { DivisionGrid } from "@/components/nfl/division-grid";
import { NFL_ROUNDS, nflBracket } from "@/components/nfl/playoffs";
import { PlayoffSection } from "@/components/data/playoff-section";
import type { Props } from "./index.server";

function More({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-9 items-center text-sm font-medium underline-offset-4 hover:underline"
    >
      {children}
    </Link>
  );
}

export default function NflOverviewPage(props: Props) {
  if ("unavailable" in props) return <NflUnavailable title="NFL" />;
  const { directory, today, boards } = props;
  if (!directory)
    return (
      <>
        <PageHeader title="NFL" />
        <NoData title="No season data available" detail="Try another season." />
      </>
    );
  const results = latestResults(directory.games, today);
  const upcoming = nextGames(directory.games, today);
  const shown = results.games.length ? results : upcoming;
  const teams = teamsByAbbreviation(directory.teams);
  // Only the newest season can still be waiting for its playoff games.
  const current = directory.season === Math.max(...directory.seasons);
  const bracket = nflBracket(directory.games, directory.teams, current);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="NFL"
        meta={<span>{directory.season} season</span>}
        actions={
          <SeasonPicker pathname="/nfl" selected={directory.season} seasons={directory.seasons} />
        }
      />
      {bracket && (
        <PlayoffSection
          bracket={bracket}
          rounds={NFL_ROUNDS.map(({ key, label }) => ({ key, label }))}
          label={`${directory.season} NFL playoff bracket`}
          empty={null}
        />
      )}
      <Section
        id="results"
        title={results.games.length ? "Latest results" : "Up next"}
        description={shown.label ?? undefined}
        actions={<More href={nflHref("games", directory.season)}>All games</More>}
      >
        {shown.games.length ? (
          <ScoreTiles games={shown.games} teams={directory.teams} />
        ) : (
          <NoData title="No games this week" detail="The schedule has no games to show yet." />
        )}
      </Section>
      <Section
        id="leaders"
        title="Leaders"
        description="Regular season"
        actions={<More href={nflHref("leaders", directory.season)}>All leaders</More>}
      >
        <div className={BOARD_GRID}>
          {boards.map((board) => (
            <LeaderBoardCard
              key={board.key}
              board={board}
              season={directory.season}
              teams={teams}
            />
          ))}
        </div>
      </Section>
      <Section
        id="standings"
        title="Standings"
        description="Regular season"
        actions={<More href={nflHref("teams", directory.season)}>All teams</More>}
      >
        <DivisionGrid
          teams={directory.teams}
          games={directory.games}
          season={directory.season}
          compact
          headingLevel={3}
        />
      </Section>
    </div>
  );
}

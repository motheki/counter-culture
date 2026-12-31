import { NflUnavailable, NoData } from "@/components/nfl-shared";
import { PageHeader } from "@/components/layout/page-header";
import { Section } from "@/components/layout/section";
import { SeasonPicker } from "@/components/season-picker";
import { ScoreTiles } from "@/components/nfl/score-tiles";
import { IntentLink as Link } from "@/components/intent-link";
import { nflHref } from "@/components/nfl-ui";
import { BOARD_GRID, LeaderBoardCard, teamsByAbbreviation } from "@/components/nfl/leader-board";
import { DivisionGrid } from "@/components/nfl/division-grid";
import { NFL_ROUNDS, playoffNote } from "@/components/nfl/playoffs";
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
  if (!props.overview)
    return (
      <>
        <PageHeader title="NFL" />
        <NoData title="No season data available" detail="Try another season." />
      </>
    );
  const { season, seasons, tables, bracket, shown, hasResults, boards } = props.overview;
  const clubs = tables.flatMap((table) => table.teams.map((row) => row.team));
  const teams = teamsByAbbreviation(clubs);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="NFL"
        meta={<span>{season} season</span>}
        actions={<SeasonPicker pathname="/nfl" selected={season} seasons={seasons} />}
      />
      {bracket && (
        <PlayoffSection
          bracket={bracket}
          description={playoffNote(season)}
          rounds={NFL_ROUNDS.map(({ key, label }) => ({ key, label }))}
          label={`${season} NFL playoff bracket`}
          empty={null}
        />
      )}
      <Section
        id="results"
        title={hasResults ? "Latest results" : "Up next"}
        description={shown.label ?? undefined}
        actions={<More href={nflHref("games", season)}>All games</More>}
      >
        {shown.games.length ? (
          <ScoreTiles games={shown.games} teams={clubs} />
        ) : (
          <NoData title="No games this week" detail="The schedule has no games to show yet." />
        )}
      </Section>
      <Section
        id="leaders"
        title="Leaders"
        description="Regular season"
        actions={<More href={nflHref("leaders", season)}>All leaders</More>}
      >
        <div className={BOARD_GRID}>
          {boards.map((board) => (
            <LeaderBoardCard key={board.key} board={board} season={season} teams={teams} />
          ))}
        </div>
      </Section>
      <Section
        id="standings"
        title="Standings"
        description="Regular season"
        actions={<More href={nflHref("teams", season)}>All teams</More>}
      >
        <DivisionGrid tables={tables} season={season} compact headingLevel={3} />
      </Section>
    </div>
  );
}

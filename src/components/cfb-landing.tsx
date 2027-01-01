import type { ReactNode } from "react";
import { IntentLink as Link } from "@/components/intent-link";
import { PageHeader } from "@/components/layout/page-header";
import { Section } from "@/components/layout/section";
import { SeasonPicker } from "@/components/season-picker";
import { Panel } from "@/components/nfl/panel";
import { CfbEmpty, CfbNote } from "@/components/cfb-shared";
import { cfbSectionHref, cfbWeekName, cfbWeekParam } from "@/components/cfb-ui";
import { CfbScoreTiles } from "@/components/college/score-tiles";
import { PollTable } from "@/components/college/poll-table";
import { ConferenceGrid } from "@/components/college/conference-grid";
import { CfbLeaderBoard } from "@/components/college/leader-board";
import { cfbRounds } from "@/components/college/playoffs";
import { PlayoffSection } from "@/components/data/playoff-section";
import type { Bracket } from "@/lib/football/bracket";
import type { highlights } from "./college/highlights";

function More({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-9 items-center text-sm font-medium underline-offset-4 hover:underline"
    >
      {children}
    </Link>
  );
}

/** The college overview: this week's featured games, the poll, leaders and standings. */
export function CfbLanding({
  overview,
  scoreboard,
  boards,
  bracket,
  unavailable = { scoreboard: false, leaders: false },
}: ReturnType<typeof highlights> & {
  /** The season's playoff, which leads the page once its field is set. */
  bracket?: Bracket | null;
  /** Sections whose query failed: shown as unavailable, never as empty. */
  unavailable?: { scoreboard: boolean; leaders: boolean };
}) {
  const { season } = overview;
  const games = scoreboard?.games ?? [];
  const week = scoreboard ? cfbWeekName(scoreboard.seasonType, scoreboard.week) : null;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="College football"
        meta={<span>{season} season · FBS</span>}
        actions={<SeasonPicker pathname="/college" selected={season} seasons={overview.seasons} />}
      />
      {bracket && (
        <PlayoffSection
          bracket={bracket}
          rounds={cfbRounds("fbs")}
          label={`${season} College Football Playoff bracket`}
          empty={null}
        />
      )}
      <Section
        id="results"
        title={scoreboard?.hasFinal ? "Latest results" : "Up next"}
        description={week ?? undefined}
        actions={
          <More
            href={cfbSectionHref(
              "games",
              season,
              scoreboard ? { week: cfbWeekParam(scoreboard.seasonType, scoreboard.week) } : {},
            )}
          >
            All {scoreboard?.total ?? ""} games
          </More>
        }
      >
        {games.length ? (
          <CfbScoreTiles games={games} />
        ) : (
          <CfbEmpty>
            {unavailable.scoreboard ? "Games are unavailable right now" : "No games this week"}
          </CfbEmpty>
        )}
      </Section>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,30rem)_minmax(0,1fr)]">
        <Panel
          id="rankings"
          title="AP Top 25"
          meta={overview.poll?.label}
          info={
            overview.poll
              ? "Records are as published with the poll. The latest poll of the season is shown."
              : undefined
          }
          infoLabel="About the poll"
        >
          {overview.poll ? (
            <PollTable poll={overview.poll} season={season} />
          ) : (
            <CfbEmpty>No AP poll published for {season}</CfbEmpty>
          )}
        </Panel>
        <Section
          id="leaders"
          title="Leaders"
          description="FBS · bowls and playoffs included"
          actions={<More href={cfbSectionHref("leaders", season)}>All leaders</More>}
        >
          {boards.length ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {boards.map((category) => (
                <CfbLeaderBoard key={category.key} category={category} season={season} />
              ))}
            </div>
          ) : (
            <CfbEmpty>
              {unavailable.leaders
                ? "Leaders are unavailable right now"
                : "No statistics recorded yet"}
            </CfbEmpty>
          )}
        </Section>
      </div>
      <Section
        id="standings"
        title="Standings"
        description="FBS conferences"
        actions={<More href={cfbSectionHref("teams", season)}>All teams</More>}
      >
        {overview.fbs.length ? (
          <ConferenceGrid
            conferences={overview.fbs}
            season={season}
            compact
            moreHref={cfbSectionHref("teams", season)}
            headingLevel={3}
          />
        ) : (
          <CfbEmpty>No conferences available</CfbEmpty>
        )}
      </Section>
      <CfbNote>
        Box scores cover {overview.fbsBoxScoreGames} of {overview.fbsGames} completed FBS games in{" "}
        {season}. Conference records exclude championship games. Divisions II and III appear only as
        opponents.
      </CfbNote>
    </div>
  );
}

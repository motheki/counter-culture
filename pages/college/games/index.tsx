import { CfbNoSeason } from "@/components/cfb-empty";
import { CfbEmpty, CfbUnavailable } from "@/components/cfb-shared";
import { cfbSectionHref, cfbWeekName, cfbWeekParam } from "@/components/cfb-ui";
import { PageHeader } from "@/components/layout/page-header";
import { Section } from "@/components/layout/section";
import { SectionBar } from "@/components/layout/section-bar";
import { InfoTip } from "@/components/layout/info-tip";
import { IntentLink as Link } from "@/components/intent-link";
import { SeasonPicker } from "@/components/season-picker";
import { PlayoffSection } from "@/components/data/playoff-section";
import { CfbScoreTiles } from "@/components/college/score-tiles";
import {
  CfbDivisionSwitch,
  CfbWeekPicker,
  type GamesQuery,
} from "@/components/college/week-picker";
import { cfbRounds, FIRST_CFP_SEASON } from "@/components/college/playoffs";
import { isUpcomingGame, sameWeek, type CfbWeekRef } from "@/components/college/schedule";
import { dayLabel } from "@/components/nfl/weeks";
import type { CfbGame, CfbWeek } from "@/lib/cfb-types";
import type { Props } from "./index.server";

const title = "Games";
function WeekSection({
  id,
  heading,
  noun,
  season,
  division,
  selected,
  weeks,
  games,
  keep,
}: {
  id: "upcoming" | "results";
  heading: string;
  noun: string;
  season: number;
  division: "fbs" | "fcs";
  selected: CfbWeek;
  weeks: CfbWeek[];
  games: CfbGame[];
  keep: GamesQuery;
}) {
  const days = new Map<string, CfbGame[]>();
  for (const game of games) {
    const day = game.date?.slice(0, 10) ?? "";
    days.set(day, [...(days.get(day) ?? []), game]);
  }
  return (
    <Section
      id={id}
      title={heading}
      actions={
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p role="status" className="text-xs text-muted-foreground tabular-nums">
            {games.length} {games.length === 1 ? "game" : "games"}
          </p>
          <CfbWeekPicker
            season={season}
            param={id === "upcoming" ? "upcoming" : "week"}
            noun={noun}
            keep={keep}
            selected={cfbWeekParam(selected.seasonType, selected.week)}
            weeks={weeks.map((entry) => ({
              value: cfbWeekParam(entry.seasonType, entry.week),
              label: cfbWeekName(entry.seasonType, entry.week),
            }))}
          />
        </div>
      }
    >
      {[...days].map(([day, fixtures]) => (
        <section key={day} aria-label={dayLabel(day)} className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold text-muted-foreground">{dayLabel(day)}</h3>
          <CfbScoreTiles games={fixtures} detail={id === "upcoming" ? "time" : "result"} />
        </section>
      ))}
      {!games.length && (
        <CfbEmpty>
          {id === "upcoming"
            ? `No ${division.toUpperCase()} games scheduled this week. Choose another week.`
            : `No ${division.toUpperCase()} results this week. Choose another week.`}
        </CfbEmpty>
      )}
    </Section>
  );
}

export default function CollegeGamesPage(props: Props) {
  if ("unavailable" in props) return <CfbUnavailable title="Games" />;
  if (props.empty)
    return (
      <CfbNoSeason
        title={title}
        pathname="/college/games"
        seasons={props.seasons}
        requested={props.requested}
      />
    );
  const { schedule, asked, plan, asOfDate, results, upcoming, bracket, division } = props;
  const { season } = schedule;
  // Only the newest season can still be waiting for its playoff games.
  const current = season === Math.max(...schedule.seasons);
  const awaited = current && (division === "fcs" || season >= FIRST_CFP_SEASON);
  const earlier = schedule.seasons.includes(season - 1) ? season - 1 : null;
  // A week the address names stays named; a default week is left to follow the season.
  const named = (week: CfbWeek | null, ...asked: (CfbWeekRef | undefined)[]) =>
    week && asked.some((ref) => ref && sameWeek(ref, week))
      ? cfbWeekParam(week.seasonType, week.week)
      : undefined;
  const keep: GamesQuery = {
    week: named(plan.results, asked.week),
    upcoming: named(plan.upcoming, asked.upcoming, asked.week),
    division: division === "fcs" ? "fcs" : undefined,
  };
  const sections = [
    ...(plan.upcoming ? [{ id: "upcoming", label: "Upcoming" }] : []),
    ...(plan.results ? [{ id: "results", label: "Results" }] : []),
    ...(bracket || awaited ? [{ id: "playoffs", label: "Playoffs" }] : []),
  ];
  const name = division === "fbs" ? "College Football Playoff" : "FCS Championship";
  return (
    <div data-testid="cfb-games-content" className="flex flex-col gap-4">
      <PageHeader
        title={title}
        meta={
          <>
            <span>{season} season</span>
            <InfoTip label="About scores">
              Scores are not live. Dates and kickoff times in UTC. FBS shows every game with an FBS
              team, FCS every game with an FCS team.
            </InfoTip>
          </>
        }
        actions={
          <>
            <CfbDivisionSwitch season={season} division={division} keep={keep} />
            <SeasonPicker pathname="/college/games" selected={season} seasons={schedule.seasons} />
          </>
        }
      />
      {sections.length > 1 && <SectionBar label="Games sections" sections={sections} />}
      <div className="flex flex-col gap-8">
        {plan.upcoming && upcoming && (
          <WeekSection
            id="upcoming"
            heading="Upcoming"
            noun="upcoming"
            season={season}
            division={division}
            selected={plan.upcoming}
            weeks={plan.upcomingWeeks}
            games={upcoming.games.filter((game) => isUpcomingGame(game, asOfDate))}
            keep={keep}
          />
        )}
        {plan.results && results && (
          <WeekSection
            id="results"
            heading="Results"
            noun="results"
            season={season}
            division={division}
            selected={plan.results}
            weeks={plan.resultWeeks}
            games={results.games.filter((game) => !isUpcomingGame(game, asOfDate))}
            keep={keep}
          />
        )}
        {(bracket || awaited) && (
          <PlayoffSection
            bracket={bracket}
            rounds={cfbRounds(division)}
            label={`${season} ${name} bracket`}
            empty={
              <>
                The {season} {name} bracket appears here once the field is set.
                {earlier !== null && (
                  <>
                    {" "}
                    <Link
                      href={`${cfbSectionHref("games", earlier, { division: keep.division })}#playoffs`}
                      className="font-medium text-foreground underline-offset-4 hover:underline"
                    >
                      See the {earlier} playoffs
                    </Link>
                  </>
                )}
              </>
            }
          />
        )}
        {!sections.length && <CfbEmpty>No games published for this season.</CfbEmpty>}
      </div>
    </div>
  );
}

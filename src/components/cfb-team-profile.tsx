import type { ReactNode } from "react";
import { BarChart3, Table2 } from "lucide-react";
import { IntentLink as Link } from "@/components/intent-link";
import { RowPreview } from "@/components/data/row-preview";
import { PageHeader } from "@/components/layout/page-header";
import { SectionBar } from "@/components/layout/section-bar";
import { sectionCrumbs } from "@/components/layout/nav-config";
import { EntityImage } from "@/components/data/entity-image";
import { StatGrid } from "@/components/data/stat-grid";
import { GroupFilter } from "@/components/data/group-filter";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { SeasonPicker } from "@/components/season-picker";
import { Panel } from "@/components/nfl/panel";
import { SwitchPanel } from "@/components/nfl/switch-panel";
import { MetricChart } from "@/components/nfl/metric-chart";
import { GroupedStatTable, StatLineTables } from "@/components/nfl/stat-table";
import { Kickoff, OutcomeChip } from "@/components/nfl/game-bits";
import { signed } from "@/components/nfl/standings";
import {
  recordedColumns,
  type Lookup,
  type StatCategory,
  type StatColumn,
} from "@/components/nfl/stat-columns";
import { CfbEmpty, CfbNote } from "@/components/cfb-shared";
import {
  cfbGameHref,
  cfbPlayerHref,
  cfbSectionHref,
  cfbTeamHref,
  cfbTeamStyle,
  recordOrDash,
} from "@/components/cfb-ui";
import type { ThemeColor } from "@/lib/football/team-colors";
import { cn } from "@/lib/utils";

import { CfbTeamMark } from "@/components/college/team-mark";
import { CfbWeekLabel, SiteMark } from "@/components/college/game-bits";
import { cfpRound, fcsRound } from "@/components/college/playoffs";
import { BOARD_GRID, CfbLeaderBoard } from "@/components/college/leader-board";
import { cfbLookup, lineStats } from "@/components/college/stat-columns";
import { formatCount, formatAverage, MISSING } from "@/lib/format";
import { CFB_GROUP_LABELS, CFB_GROUPS, isCfbGroup, ratio } from "@/lib/cfb/metrics";
import type { CfbRecord, CfbRosterPlayer, CfbScheduleGame, CfbTeamProfile } from "@/lib/cfb-types";

const VIEW_ICONS = {
  table: (
    <>
      <Table2 aria-hidden="true" />
      <span className="sr-only sm:not-sr-only">Table</span>
    </>
  ),
  chart: (
    <>
      <BarChart3 aria-hidden="true" />
      <span className="sr-only sm:not-sr-only">Chart</span>
    </>
  ),
};

const played = (r: CfbRecord) => r.wins + r.losses + r.ties;

type Totals = NonNullable<CfbTeamProfile["team"]["totals"]>;
const total =
  (key: keyof Totals) =>
  (get: Lookup): number | null =>
    get(key);
const column = (
  id: keyof Totals | "third",
  abbr: string,
  label: string,
  value: (get: Lookup) => number | null,
  kind: StatColumn["kind"] = "count",
): StatColumn => ({ id, abbr, label, short: label, kind, value });
/** Team box-score totals in the shared table vocabulary. */
const TEAM_CATEGORIES: StatCategory[] = [
  {
    id: "passing",
    label: "Offense",
    columns: [
      column("totalYards", "YDS", "Total yards", total("totalYards")),
      column("passYards", "PASS", "Passing yards", total("passYards")),
      column("rushYards", "RUSH", "Rushing yards", total("rushYards")),
      column("firstDowns", "1D", "First downs", total("firstDowns")),
      column(
        "third",
        "3D%",
        "Third-down conversion rate",
        (get) => ratio(get("thirdDownConversions"), get("thirdDownAttempts"), 100),
        "percent",
      ),
      column("turnovers", "TO", "Turnovers", total("turnovers")),
      column("penalties", "PEN", "Penalties", total("penalties")),
      column("penaltyYards", "PEN YDS", "Penalty yards", total("penaltyYards")),
    ],
  },
  {
    id: "defense",
    label: "Defense",
    columns: [
      column("yardsAllowed", "YDS", "Yards allowed", total("yardsAllowed")),
      column("passYardsAllowed", "PASS", "Passing yards allowed", total("passYardsAllowed")),
      column("rushYardsAllowed", "RUSH", "Rushing yards allowed", total("rushYardsAllowed")),
      column("takeaways", "TAKE", "Takeaways", total("takeaways")),
    ],
  },
];
function totalsLookup(totals: Totals): Lookup {
  const fields: Readonly<Record<string, number | null | undefined>> = totals;
  return (key) => {
    const value = fields[key];
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  };
}

/** One row a game: its week, the opponent, then the result or the kickoff. */
function ScheduleList({
  games,
  season,
  upcoming = false,
}: {
  games: CfbScheduleGame[];
  season: number;
  /** Games still to be played: the kickoff, and what the game is, are shown. */
  upcoming?: boolean;
}) {
  return (
    <ol className="flex flex-col">
      {games.map((game) => {
        const outcome = game.result;
        return (
          <li key={game.gameId} className="border-b dotted-edge last:border-0">
            <div className="grid min-h-10 grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-2 text-sm">
              <CfbWeekLabel
                seasonType={game.seasonType}
                week={game.week}
                className="text-muted-foreground"
              />
              <span className="flex min-w-0 items-center gap-1.5" title={game.notes ?? undefined}>
                <SiteMark site={game.site} />
                <CfbTeamMark
                  team={{
                    teamId: game.opponentId,
                    name: game.opponent,
                    rank: game.opponentRank,
                  }}
                  season={season}
                  linked={game.opponentLinked}
                  className="min-w-0"
                />
                {game.conferenceGame && (
                  <abbr
                    title="Conference game"
                    className="shrink-0 text-[0.625rem] font-semibold text-muted-foreground no-underline"
                  >
                    CONF
                  </abbr>
                )}
              </span>
              <Link
                href={cfbGameHref(game.gameId)}
                className="flex min-h-9 items-center justify-end gap-1.5 text-right tabular-nums hover:underline"
                aria-label={
                  outcome
                    ? `${outcome === "W" ? "Win" : outcome === "L" ? "Loss" : "Tie"} ${game.pointsFor}–${game.pointsAgainst}, game details`
                    : "Game details"
                }
              >
                {outcome ? (
                  <>
                    <OutcomeChip outcome={outcome} />
                    <span className="w-12 font-medium">
                      {formatCount(game.pointsFor)}–{formatCount(game.pointsAgainst)}
                    </span>
                  </>
                ) : upcoming ? (
                  <Kickoff date={game.date} />
                ) : (
                  <span className="text-xs text-muted-foreground">No result</span>
                )}
              </Link>
            </div>
            {upcoming && game.notes && (
              <p className="truncate pb-2 pl-14 text-xs text-muted-foreground">{game.notes}</p>
            )}
          </li>
        );
      })}
    </ol>
  );
}

const groupOrder = (group: string | null) => {
  const index = CFB_GROUPS.findIndex((id) => id === group);
  return index < 0 ? CFB_GROUPS.length : index;
};
export function orderRoster(roster: CfbRosterPlayer[]): CfbRosterPlayer[] {
  return [...roster].sort(
    (a, b) =>
      groupOrder(a.group) - groupOrder(b.group) ||
      b.games - a.games ||
      a.name.localeCompare(b.name),
  );
}

const CLASS_YEARS: Record<string, string> = {
  freshman: "FR",
  sophomore: "SO",
  junior: "JR",
  senior: "SR",
  graduate: "GR",
};
function ClassYear({ value }: { value: string | null }) {
  if (!value) return MISSING;
  const short =
    CLASS_YEARS[
      value
        .trim()
        .toLowerCase()
        .replace(/^redshirt\s+/, "")
    ];
  return short ? (
    <abbr title={value} className="no-underline">
      {/^redshirt/i.test(value) ? `R-${short}` : short}
    </abbr>
  ) : (
    value
  );
}

type RosterRow = { key: string; get: Lookup; player: CfbRosterPlayer };

function Roster({
  roster,
  season,
  teamName,
}: {
  roster: CfbRosterPlayer[];
  season: number;
  teamName: string;
}) {
  const ordered = orderRoster(roster);
  const groups = [...new Set(ordered.map((player) => player.group ?? "OTHER"))].map((id) => {
    const players = ordered.filter((player) => (player.group ?? "OTHER") === id);
    const rows: RosterRow[] = players.map((player) => ({
      key: player.playerId,
      get: cfbLookup(player.stats),
      player,
    }));
    const label = isCfbGroup(id) ? CFB_GROUP_LABELS[id].singular : id === "OTHER" ? "Other" : id;
    return {
      id,
      label: id === "OTHER" ? "Other" : id,
      title: `${label} (${players.length})`,
      count: players.length,
      content: (
        <section aria-label={`${teamName} ${label}`} className="flex flex-col">
          <h3 className="flex items-baseline gap-2 text-xs font-semibold">
            {label}
            <span className="font-normal text-muted-foreground tabular-nums">{players.length}</span>
          </h3>
          <GroupedStatTable<RosterRow>
            label={`${teamName} ${label}`}
            stats={recordedColumns(
              lineStats(id === "OTHER" ? null : id),
              rows.map((row) => row.get),
            )}
            rows={rows}
            lead={[
              {
                key: "player",
                header: "Player",
                className: "min-w-44",
                cell: (row) => (
                  <Link
                    href={cfbPlayerHref(row.player.playerId, season)}
                    className="inline-flex min-h-8 max-w-52 items-center gap-2 hover:underline"
                  >
                    <EntityImage
                      decorative
                      src={row.player.headshot}
                      name={row.player.name}
                      size="xs"
                      kind="headshot"
                    />
                    <span className="truncate font-medium">{row.player.name}</span>
                    {row.player.jersey && (
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {row.player.jersey}
                      </span>
                    )}
                  </Link>
                ),
              },
              {
                key: "pos",
                header: "Pos",
                cell: (row) => row.player.position ?? MISSING,
              },
              {
                key: "class",
                header: (
                  <abbr title="Class year" className="no-underline">
                    Cl
                  </abbr>
                ),
                cell: (row) => <ClassYear value={row.player.classYear} />,
              },
              {
                key: "gp",
                header: (
                  <abbr title="Games with a box-score line" className="no-underline">
                    GP
                  </abbr>
                ),
                numeric: true,
                cell: (row) => formatCount(row.player.games || null),
              },
            ]}
          />
        </section>
      ),
    };
  });
  return <GroupFilter label="Position group" groups={groups} />;
}

export function CfbTeamProfile({
  profile,
  recruiting,
  chart,
  asOfDate,
}: {
  profile: CfbTeamProfile;
  /** The UTC date: an unplayed game before it has no result and is not upcoming. */
  asOfDate?: string;
  /** The team's recruiting class panel, when one is published. */
  recruiting?: ReactNode;
  /** The club's chart color per theme; the clamped team color without it. */
  chart?: ThemeColor | null;
}) {
  const { team, season } = profile;
  const fbs = team.subdivision === "fbs";
  const history = [...profile.history].sort((a, b) => b.season - a.season);
  const schedule = team.schedule;
  const results = schedule.filter((game) => game.result);
  const upcoming = schedule.filter(
    (game) =>
      !game.result &&
      !game.completed &&
      (!asOfDate || game.date === null || game.date.slice(0, 10) >= asOfDate),
  );
  // Played games, and any left without a result, in schedule order.
  const past = schedule.filter((game) => !upcoming.includes(game));
  const inPlayoff = schedule.some((game) => (fbs ? cfpRound : fcsRound)(game.notes) !== null);
  const diff = team.pointsFor - team.pointsAgainst;
  const totals = team.totals ? totalsLookup(team.totals) : null;
  const headshots = new Map(profile.roster.map((player) => [player.playerId, player.headshot]));
  const items = [
    { key: "record", label: "Record", value: recordOrDash(team.overall) },
    {
      key: "conf",
      label: team.conference,
      value: recordOrDash(team.conferenceRecord),
    },
    { key: "home", label: "Home", value: recordOrDash(team.home) },
    { key: "away", label: "Away", value: recordOrDash(team.away) },
    ...(played(team.neutral)
      ? [
          {
            key: "neutral",
            label: "Neutral",
            value: recordOrDash(team.neutral),
          },
        ]
      : []),
    {
      key: "ppg",
      label: "Points/game",
      title: "Points scored per game",
      value: formatAverage(ratio(team.pointsFor, team.games)),
    },
    {
      key: "papg",
      label: "Allowed/game",
      title: "Points allowed per game",
      value: formatAverage(ratio(team.pointsAgainst, team.games)),
    },
    {
      key: "diff",
      label: "Point diff",
      value: team.games ? signed(diff) : MISSING,
    },
    {
      key: "rank",
      label: "AP rank",
      value: team.rank === null ? MISSING : `#${team.rank}`,
    },
  ];
  const sections = [
    { id: "overview", label: "Overview" },
    ...(upcoming.length ? [{ id: "upcoming", label: "Upcoming" }] : []),
    ...(past.length || !upcoming.length ? [{ id: "games", label: "Results" }] : []),
    { id: "statistics", label: "Statistics" },
    ...(team.leaders.length ? [{ id: "leaders", label: "Leaders" }] : []),
    { id: "roster", label: "Roster" },
    ...(recruiting ? [{ id: "recruiting", label: "Recruiting" }] : []),
    ...(history.length ? [{ id: "history", label: "History" }] : []),
  ];
  return (
    <div
      className={cn("team-surface flex flex-col gap-4", chart && "team-brand")}
      style={cfbTeamStyle(team, chart)}
    >
      <PageHeader
        breadcrumbs={[...sectionCrumbs("college", "teams", season), { label: team.name }]}
        title={team.name}
        media={<EntityImage name={team.name} src={team.logo} size="lg" kind="logo" priority />}
        meta={
          <>
            {team.rank !== null && (
              <Badge variant="secondary" className="h-6 px-2 text-sm tabular-nums">
                <span className="sr-only">AP rank </span>#{team.rank}
              </Badge>
            )}
            {team.mascot && <span>{team.mascot}</span>}
            <span>
              {team.conference} · {team.subdivision.toUpperCase()}
            </span>
            {team.games > 0 && (
              <span className="font-medium text-foreground tabular-nums">
                {recordOrDash(team.overall)}
              </span>
            )}
            {(team.venue || team.location) && (
              <span className="hidden md:inline">
                {[team.venue, team.location].filter(Boolean).join(", ")}
              </span>
            )}
          </>
        }
        actions={
          <SeasonPicker
            pathname={`/college/teams/${team.teamId}`}
            selected={season}
            seasons={profile.seasons}
          />
        }
      />
      <SectionBar label="Profile sections" sections={sections} />
      <Panel
        id="overview"
        title={`${season} season`}
        meta={`${team.games} games`}
        info="Records include bowls and playoffs; the conference record excludes championship games. AP rank is the latest of the season."
        infoLabel="About the record"
      >
        <StatGrid
          items={items}
          className="grid-cols-3 sm:grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))]"
        />
        {results.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>Last {Math.min(5, results.length)}</span>
            <span className="flex gap-1">
              {results.slice(-5).map((game) => (
                <OutcomeChip key={game.gameId} outcome={game.result!} />
              ))}
            </span>
          </div>
        )}
      </Panel>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        {/* The games to come and the games played share one column. */}
        <div className="flex min-w-0 flex-col gap-4">
          {upcoming.length > 0 && (
            <Panel
              id="upcoming"
              title="Upcoming"
              meta={`${upcoming.length} ${upcoming.length === 1 ? "game" : "games"}`}
              info="Opponent ranks are the latest published. N is a neutral site. Dates and kickoff times in UTC."
              infoLabel="About the upcoming games"
            >
              <ScheduleList games={upcoming} season={season} upcoming />
            </Panel>
          )}
          {(past.length > 0 || !upcoming.length) && (
            <Panel
              id="games"
              title="Results"
              meta={`${results.length} played`}
              info="Opponent ranks are at kickoff. Postseason games are marked POST; N is a neutral site. Dates in UTC."
              infoLabel="About the results"
              actions={
                inPlayoff ? (
                  <Link
                    href={`${cfbSectionHref("games", season, { division: fbs ? undefined : "fcs" })}#playoffs`}
                    className="inline-flex min-h-9 items-center text-xs font-medium underline-offset-4 hover:underline"
                  >
                    Playoff bracket
                  </Link>
                ) : undefined
              }
            >
              {past.length ? (
                <ScheduleList games={past} season={season} />
              ) : (
                <CfbEmpty>No games scheduled</CfbEmpty>
              )}
            </Panel>
          )}
        </div>
        {/* Statistics and leaders share the column beside the schedule, so
            neither leaves a tall gap next to it. */}
        <div className="flex min-w-0 flex-col gap-4">
          <SwitchPanel
            id="statistics"
            title="Team statistics"
            meta={team.totals ? `${team.totals.games} of ${team.games} games` : undefined}
            label="Statistics scale"
            keepMounted
            info="From team box scores, which some games lack; per-game values divide by the games that have one."
            infoLabel="About team statistics"
            views={
              totals && team.totals
                ? [
                    {
                      id: "total",
                      label: "Total",
                      content: (
                        <StatLineTables
                          categories={TEAM_CATEGORIES}
                          label={`${season} totals`}
                          lines={[
                            {
                              key: "total",
                              label: String(season),
                              get: totals,
                            },
                          ]}
                        />
                      ),
                    },
                    {
                      id: "game",
                      label: "Per game",
                      content: (
                        <StatLineTables
                          categories={TEAM_CATEGORIES}
                          label={`${season} per game`}
                          lines={[
                            {
                              key: "game",
                              label: "Per game",
                              get: totals,
                              games: team.totals.games,
                            },
                          ]}
                        />
                      ),
                    },
                  ]
                : [
                    {
                      id: "none",
                      label: "Total",
                      content: <CfbEmpty>No team box scores recorded</CfbEmpty>,
                    },
                  ]
            }
          />
          {team.leaders.length > 0 && (
            <Panel id="leaders" title="Team leaders" meta={String(season)}>
              <div className={BOARD_GRID}>
                {team.leaders.map((category) => (
                  <CfbLeaderBoard
                    key={category.key}
                    category={category}
                    season={season}
                    showTeam={false}
                    headshots={headshots}
                  />
                ))}
              </div>
            </Panel>
          )}
        </div>
      </div>
      <Panel
        id="roster"
        title="Roster"
        meta={`${profile.roster.length} players`}
        info="Totals from games with a box score; GP counts games with a box-score line."
        infoLabel="About roster statistics"
      >
        {profile.roster.length ? (
          <Roster roster={profile.roster} season={season} teamName={team.name} />
        ) : (
          <CfbEmpty>
            {fbs ? "No roster published for this season" : "Rosters cover FBS programs"}
          </CfbEmpty>
        )}
      </Panel>
      {recruiting}
      {history.length > 0 && (
        <SwitchPanel
          id="history"
          title="Season history"
          meta={`${history.length} ${history.length === 1 ? "season" : "seasons"}`}
          label="History view"
          info="Available seasons only; this is not a complete program history."
          infoLabel="About season history"
          views={[
            {
              id: "table",
              label: VIEW_ICONS.table,
              title: "Table",
              content: (
                <RowPreview count={history.length} noun="seasons">
                  <Table aria-label={`${team.name} season history`}>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead scope="col">Season</TableHead>
                        <TableHead scope="col">Conference</TableHead>
                        <TableHead scope="col" numeric>
                          <abbr title="Overall record" className="no-underline">
                            W-L
                          </abbr>
                        </TableHead>
                        <TableHead scope="col" numeric>
                          <abbr title="Conference record" className="no-underline">
                            CONF
                          </abbr>
                        </TableHead>
                        <TableHead scope="col" numeric>
                          <abbr title="Points for" className="no-underline">
                            PF
                          </abbr>
                        </TableHead>
                        <TableHead scope="col" numeric>
                          <abbr title="Points against" className="no-underline">
                            PA
                          </abbr>
                        </TableHead>
                        <TableHead scope="col" numeric>
                          <abbr title="Point differential" className="no-underline">
                            DIFF
                          </abbr>
                        </TableHead>
                        <TableHead scope="col" numeric>
                          <abbr title="Latest AP rank of the season" className="no-underline">
                            AP
                          </abbr>
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {history.map((entry) => (
                        <TableRow key={entry.season}>
                          <TableHead scope="row" className="font-normal">
                            <Link
                              href={cfbTeamHref(team.teamId, entry.season)}
                              aria-current={entry.season === season ? "page" : undefined}
                              className="inline-flex min-h-8 items-center font-medium text-foreground tabular-nums hover:underline aria-[current=page]:underline"
                            >
                              {entry.season}
                            </Link>
                          </TableHead>
                          <TableCell>
                            {entry.conference}
                            <span className="ml-1.5 text-xs text-muted-foreground">
                              {entry.subdivision.toUpperCase()}
                            </span>
                          </TableCell>
                          <TableCell numeric>{recordOrDash(entry.overall)}</TableCell>
                          <TableCell numeric>{recordOrDash(entry.conferenceRecord)}</TableCell>
                          <TableCell numeric>
                            {entry.games ? formatCount(entry.pointsFor) : MISSING}
                          </TableCell>
                          <TableCell numeric>
                            {entry.games ? formatCount(entry.pointsAgainst) : MISSING}
                          </TableCell>
                          <TableCell numeric>
                            {entry.games ? signed(entry.pointsFor - entry.pointsAgainst) : MISSING}
                          </TableCell>
                          <TableCell numeric>
                            {entry.rank === null ? MISSING : `#${entry.rank}`}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </RowPreview>
              ),
            },
            {
              id: "chart",
              label: VIEW_ICONS.chart,
              title: "Chart",
              content: (
                <MetricChart
                  label="Season history"
                  series={[
                    {
                      key: "wins",
                      label: "Wins",
                      kind: "count" as const,
                      value: (e: (typeof history)[number]) => (e.games ? e.overall.wins : null),
                    },
                    {
                      key: "ppg",
                      label: "Points per game",
                      kind: "average" as const,
                      value: (e: (typeof history)[number]) => ratio(e.pointsFor, e.games),
                    },
                    {
                      key: "papg",
                      label: "Points allowed per game",
                      kind: "average" as const,
                      value: (e: (typeof history)[number]) => ratio(e.pointsAgainst, e.games),
                    },
                    {
                      key: "diff",
                      label: "Point differential",
                      kind: "count" as const,
                      value: (e: (typeof history)[number]) =>
                        e.games ? e.pointsFor - e.pointsAgainst : null,
                    },
                  ].map(({ value, ...series }) => ({
                    ...series,
                    points: [...history].reverse().map((entry) => ({
                      label: String(entry.season),
                      value: value(entry),
                    })),
                  }))}
                />
              ),
            },
          ]}
        />
      )}
      <CfbNote>
        Player box scores cover {team.boxScoreGames} of {team.games} completed games.
      </CfbNote>
    </div>
  );
}

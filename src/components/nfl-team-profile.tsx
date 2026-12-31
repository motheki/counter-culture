import { BarChart3, Table2 } from "lucide-react";
import { IntentLink as Link } from "@/components/intent-link";
import { RowPreview } from "@/components/data/row-preview";
import { PageHeader } from "@/components/layout/page-header";
import { SectionBar } from "@/components/layout/section-bar";
import { sectionCrumbs } from "@/components/layout/nav-config";
import { StatGrid } from "@/components/data/stat-grid";
import { EntityImage } from "@/components/data/entity-image";
import type { NflGame, NflTeam, TeamProfile } from "@/lib/nfl-types";
import { SeasonPicker } from "@/components/season-picker";
import { gameHref, nflHref, teamStyle } from "@/components/nfl-ui";
import type { ThemeColor } from "@/lib/football/team-colors";
import { cn } from "@/lib/utils";

import { formatCount, formatPercent, formatRecord, formatStat } from "@/lib/format";
import { Panel } from "@/components/nfl/panel";
import { SwitchPanel } from "@/components/nfl/switch-panel";
import { BoxScoreNotice, SeasonFallbackNotice } from "@/components/nfl/notice";
import { MetricChart } from "@/components/nfl/metric-chart";
import { StatLineTables } from "@/components/nfl/stat-table";
import { TeamMark } from "@/components/nfl/team-mark";
import { TeamRoster } from "@/components/nfl/team-roster";
import {
  OutcomeChip,
  WeekLabel,
  Kickoff,
  shortDate,
  teamGame,
  type TeamGame,
} from "@/components/nfl/game-bits";
import { nflByes, nflPlayoffRounds, type NflRound } from "@/components/nfl/playoffs";
import {
  formatRecord3,
  ordinalRank,
  signed,
  standings,
  type Standing,
} from "@/components/nfl/standings";
import { STAT_CATEGORIES, metricLookup, type Lookup } from "@/components/nfl/stat-columns";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const TEAM_CATEGORIES = [
  STAT_CATEGORIES.passing,
  STAT_CATEGORIES.rushing,
  STAT_CATEGORIES.defense,
  STAT_CATEGORIES.kicking,
  STAT_CATEGORIES.punting,
  STAT_CATEGORIES.returns,
  STAT_CATEGORIES.fumbles,
];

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

function historyRow(metrics: { key: string; value: number | null }[]) {
  const get: Lookup = (key) => metrics.find((metric) => metric.key === key)?.value ?? null;
  const wins = get("wins");
  const losses = get("losses");
  const ties = get("ties");
  const pf = get("points_for") ?? get("pointsFor");
  const pa = get("points_against") ?? get("pointsAgainst");
  const games =
    get("games") ?? (wins !== null && losses !== null ? wins + losses + (ties ?? 0) : null);
  return {
    wins,
    losses,
    ties,
    pf,
    pa,
    games,
    diff: pf !== null && pa !== null ? pf - pa : null,
  };
}

export function NflTeamProfile({
  profile: p,
  teams,
  seasons,
  asOfDate,
  leagueGames,
  chart,
}: {
  profile: Omit<TeamProfile, "sources">;
  teams: NflTeam[];
  seasons: number[];
  asOfDate?: string;
  /** Every game of the season, for the division standing; absent when unavailable. */
  leagueGames?: NflGame[] | null;
  /** The club's chart color per theme; the clamped team color without it. */
  chart?: ThemeColor | null;
}) {
  const byId = new Map(teams.map((team) => [team.id, team]));
  const table = standings(teams.length ? teams : [p.team], leagueGames ?? p.games);
  const standing: Standing | undefined = table.get(p.team.id);
  const divisionSize = [...table.values()].filter(
    (row) => row.team.division && row.team.division === p.team.division,
  ).length;
  const schedule = [...p.games]
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .map((game) => teamGame(game, p.team.id));
  const played = schedule.filter((entry) => entry.outcome !== null);
  const upcoming = schedule.filter(
    (entry) =>
      entry.outcome === null &&
      !entry.game.completed &&
      (!asOfDate || entry.game.date.slice(0, 10) >= asOfDate),
  );
  // Played games, and any left without a result, in schedule order.
  const results = schedule.filter((entry) => !upcoming.includes(entry));
  const rounds = leagueGames || p.season >= 1999 ? nflPlayoffRounds(leagueGames ?? p.games) : null;
  const playoffLink = rounds?.size ? (
    <Link
      href={`${nflHref("games", p.season)}#playoffs`}
      className="inline-flex min-h-9 items-center text-xs font-medium underline-offset-4 hover:underline"
    >
      Playoff bracket
    </Link>
  ) : null;
  const playoffResults = results.some((entry) => entry.game.seasonType === "POST");
  const playoffUpcoming = upcoming.some((entry) => entry.game.seasonType === "POST");
  const bye =
    !playoffResults &&
    !playoffUpcoming &&
    rounds?.size &&
    leagueGames &&
    nflByes(leagueGames, teams).some((team) => team.id === p.team.id);
  const totals = metricLookup(p.metrics);
  const games = totals("games");
  const history = [...(p.seasonHistory ?? [])]
    .sort((a, b) => b.season - a.season)
    .map((row) => ({ season: row.season, ...historyRow(row.metrics) }));
  const record = standing?.overall;
  const items = [
    {
      key: "record",
      label: "Record",
      value: record
        ? formatRecord3(record)
        : formatRecord(totals("wins"), totals("losses"), totals("ties")),
    },
    {
      key: "division",
      label: p.team.division ?? "Division",
      value:
        leagueGames && standing && record && record.w + record.l + record.t > 0 && divisionSize > 1
          ? `${ordinalRank(standing.rank)} of ${divisionSize}`
          : "—",
    },
    {
      key: "home",
      label: "Home",
      value: standing ? formatRecord3(standing.home) : "—",
    },
    {
      key: "away",
      label: "Away",
      value: standing ? formatRecord3(standing.away) : "—",
    },
    {
      key: "pf",
      label: "Points for",
      value: formatCount(standing?.pointsFor ?? totals("points_for")),
    },
    {
      key: "pa",
      label: "Points against",
      value: formatCount(standing?.pointsAgainst ?? totals("points_against")),
    },
    {
      key: "diff",
      label: "Point diff",
      value:
        standing && record && record.w + record.l + record.t > 0
          ? signed(standing.pointsFor - standing.pointsAgainst)
          : "—",
    },
  ];
  const hasStats = TEAM_CATEGORIES.some((category) =>
    category.columns.some((column) => column.value(totals) !== null),
  );
  return (
    <div
      className={cn("team-surface flex flex-col gap-4", chart && "team-brand")}
      style={teamStyle(p.team, chart)}
    >
      <PageHeader
        breadcrumbs={[...sectionCrumbs("nfl", "teams", p.season), { label: p.team.name }]}
        title={p.team.name}
        media={<EntityImage name={p.team.name} src={p.team.logo} size="lg" kind="logo" priority />}
        meta={
          <>
            <span>{[p.team.conference, p.team.division].filter(Boolean).join(" · ") || "—"}</span>
            {record && record.w + record.l + record.t > 0 && (
              <span className="font-medium text-foreground tabular-nums">
                {formatRecord3(record)}
              </span>
            )}
          </>
        }
        actions={
          <SeasonPicker
            pathname={`/nfl/teams/${p.team.id}`}
            selected={p.season}
            seasons={p.seasons ?? seasons}
          />
        }
      >
        <SeasonFallbackNotice value={p.seasonFallback} />
        <BoxScoreNotice coverage={p.coverage} />
      </PageHeader>
      <SectionBar
        label="Profile sections"
        sections={[
          { id: "overview", label: "Overview" },
          ...(upcoming.length ? [{ id: "upcoming", label: "Upcoming" }] : []),
          ...(results.length || !upcoming.length ? [{ id: "games", label: "Results" }] : []),
          { id: "statistics", label: "Statistics" },
          { id: "roster", label: "Roster" },
          ...(history.length ? [{ id: "history", label: "History" }] : []),
        ]}
      />
      <Panel
        id="overview"
        title={`${p.season} season`}
        meta="Regular season"
        info="Standing by win percentage, then point differential; not the NFL's full tiebreaking procedure."
        infoLabel="About the standing"
      >
        <StatGrid
          items={items}
          className="grid-cols-3 sm:grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))]"
        />
        {standing && standing.recent.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>Last {Math.min(5, standing.recent.length)}</span>
            <span className="flex gap-1">
              {standing.recent
                .slice(0, 5)
                .reverse()
                .map((outcome, index) => (
                  <OutcomeChip key={index} outcome={outcome} />
                ))}
            </span>
          </div>
        )}
      </Panel>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        {/* The games to come and the games played share the column beside the statistics. */}
        <div className="flex min-w-0 flex-col gap-4">
          {upcoming.length > 0 && (
            <Panel
              id="upcoming"
              title="Upcoming"
              meta={`${upcoming.length} ${upcoming.length === 1 ? "game" : "games"}`}
              info="Preseason and playoff games are marked. Dates and kickoff times in UTC."
              infoLabel="About the upcoming games"
              actions={!playoffResults && playoffUpcoming ? playoffLink : null}
            >
              <GameList
                entries={upcoming}
                teams={byId}
                season={p.season}
                rounds={rounds}
                upcoming
              />
            </Panel>
          )}
          {(results.length > 0 || !upcoming.length) && (
            <Panel
              id="games"
              title="Results"
              meta={`${played.length} played`}
              info="Preseason and playoff games are marked. Dates in UTC."
              infoLabel="About the results"
              actions={playoffResults || bye ? playoffLink : null}
            >
              {results.length ? (
                <GameList entries={results} teams={byId} season={p.season} rounds={rounds} />
              ) : (
                <Empty>No games scheduled</Empty>
              )}
            </Panel>
          )}
        </div>
        <SwitchPanel
          id="statistics"
          title="Team statistics"
          meta={games ? `${formatCount(games)} games with box scores` : undefined}
          label="Statistics scale"
          keepMounted
          info="Regular season, summed from recorded player box scores."
          infoLabel="About team statistics"
          views={[
            {
              id: "total",
              label: "Total",
              content: hasStats ? (
                <StatLineTables
                  categories={TEAM_CATEGORIES}
                  label={`${p.season} totals`}
                  lines={[{ key: "total", label: String(p.season), get: totals }]}
                />
              ) : (
                <Empty>No team statistics recorded</Empty>
              ),
            },
            {
              id: "game",
              label: "Per game",
              content: hasStats ? (
                <StatLineTables
                  categories={TEAM_CATEGORIES}
                  label={`${p.season} per game`}
                  lines={[{ key: "game", label: "Per game", get: totals, games }]}
                />
              ) : (
                <Empty>No team statistics recorded</Empty>
              ),
            },
          ]}
        />
      </div>
      <Panel
        id="roster"
        title="Roster"
        meta={`${p.players.length} players`}
        info={
          p.rosterStatsScope === "team"
            ? "Statistics with this team only; traded players' other games are excluded."
            : "Full-season statistics, including games for other teams."
        }
        infoLabel="About roster statistics"
      >
        {p.players.length ? (
          <TeamRoster players={p.players} season={p.season} teamName={p.team.name} />
        ) : (
          <Empty>Roster unavailable</Empty>
        )}
      </Panel>
      {history.length > 0 && (
        <SwitchPanel
          id="history"
          title="Season history"
          meta={`${history.length} ${history.length === 1 ? "season" : "seasons"}`}
          label="History view"
          info="Seasons with recorded games only; this is not a complete franchise history."
          infoLabel="About season history"
          views={[
            {
              id: "table",
              label: VIEW_ICONS.table,
              title: "Table",
              content: (
                <RowPreview count={history.length} noun="seasons">
                  <Table aria-label={`${p.team.name} season history`}>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead scope="col">Season</TableHead>
                        <TableHead scope="col" numeric>
                          Record
                        </TableHead>
                        <TableHead scope="col" numeric>
                          <abbr title="Win percentage" className="no-underline">
                            PCT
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
                          <abbr title="Points per game" className="no-underline">
                            PF/G
                          </abbr>
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {history.map((row) => (
                        <TableRow key={row.season}>
                          <TableHead scope="row" className="font-normal">
                            <Link
                              href={`/nfl/teams/${encodeURIComponent(p.team.id)}?season=${row.season}`}
                              aria-current={row.season === p.season ? "page" : undefined}
                              className="inline-flex min-h-8 items-center font-medium tabular-nums hover:underline"
                            >
                              {row.season}
                            </Link>
                          </TableHead>
                          <TableCell numeric>
                            {formatRecord(row.wins, row.losses, row.ties)}
                          </TableCell>
                          <TableCell numeric>
                            {row.games && row.wins !== null
                              ? formatPercent(((row.wins + (row.ties ?? 0) / 2) / row.games) * 100)
                              : "—"}
                          </TableCell>
                          <TableCell numeric>{formatCount(row.pf)}</TableCell>
                          <TableCell numeric>{formatCount(row.pa)}</TableCell>
                          <TableCell numeric>
                            {row.diff === null ? "—" : signed(row.diff)}
                          </TableCell>
                          <TableCell numeric>
                            {row.pf !== null && row.games
                              ? formatStat(row.pf / row.games, "average")
                              : "—"}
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
                  series={(
                    [
                      ["wins", "Wins", "count"],
                      ["diff", "Point differential", "count"],
                      ["pf", "Points for", "count"],
                      ["pa", "Points against", "count"],
                    ] as const
                  ).map(([key, label, kind]) => ({
                    key,
                    label,
                    kind,
                    points: [...history].reverse().map((row) => ({
                      label: String(row.season),
                      value: row[key],
                    })),
                  }))}
                />
              ),
            },
          ]}
        />
      )}
    </div>
  );
}

/** One row a game: its week, the opponent, then the result or the kickoff. */
function GameList({
  entries,
  teams,
  season,
  rounds,
  upcoming = false,
}: {
  entries: TeamGame[];
  teams: Map<string, NflTeam>;
  season: number;
  rounds: Map<number, NflRound> | null;
  upcoming?: boolean;
}) {
  return (
    <ol className="flex flex-col">
      {entries.map((entry) => (
        <li key={entry.game.id} className="border-b dotted-edge last:border-0">
          <div className="grid min-h-10 grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-2 text-sm">
            <WeekLabel
              game={entry.game}
              round={entry.game.seasonType === "POST" ? rounds?.get(entry.game.week) : undefined}
              className="text-muted-foreground"
            />
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="w-3 text-xs text-muted-foreground">{entry.home ? "vs" : "@"}</span>
              <TeamMark
                id={entry.opponent}
                team={teams.get(entry.opponent)}
                season={season}
                className="sm:hidden"
              />
              <TeamMark
                id={entry.opponent}
                team={teams.get(entry.opponent)}
                season={season}
                name="full"
                className="hidden min-w-0 sm:inline-flex"
              />
            </span>
            <Link
              href={gameHref(entry.game.id)}
              className="flex min-h-9 items-center justify-end gap-1.5 text-right tabular-nums hover:underline"
              aria-label={
                entry.outcome
                  ? `${entry.outcome === "W" ? "Win" : entry.outcome === "L" ? "Loss" : "Tie"} ${entry.for}–${entry.against}, game details`
                  : `${shortDate(entry.game.date, true)}, game details`
              }
            >
              {entry.outcome ? (
                <>
                  <OutcomeChip outcome={entry.outcome} />
                  <span className="w-12 font-medium">
                    {formatCount(entry.for)}–{formatCount(entry.against)}
                  </span>
                </>
              ) : upcoming ? (
                <Kickoff date={entry.game.date} />
              ) : (
                <span className="text-xs text-muted-foreground">No result</span>
              )}
            </Link>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>;
}

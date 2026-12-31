import { BarChart3, Table2 } from "lucide-react";
import { IntentLink as Link } from "@/components/intent-link";
import { PageHeader } from "@/components/layout/page-header";
import { SectionBar } from "@/components/layout/section-bar";
import { sectionCrumbs } from "@/components/layout/nav-config";
import { StatGrid } from "@/components/data/stat-grid";
import { EntityImage } from "@/components/data/entity-image";
import { advancedMetrics } from "@/components/nfl-order";
import type { NflGame, NflTeam, PlayerProfile } from "@/lib/nfl-types";
import { Badge } from "@/components/ui/badge";
import { SeasonPicker } from "@/components/season-picker";
import { gameHref, height, teamStyle } from "@/components/nfl-ui";
import type { ThemeColor } from "@/lib/football/team-colors";
import { cn } from "@/lib/utils";

import { formatCount, formatStat } from "@/lib/format";
import { contextMetrics } from "@/lib/football/position-metrics";
import { SPIDER_GROUPS, spiderAxes, type SpiderPeers } from "@/lib/football/spider";
import { Panel } from "@/components/nfl/panel";
import { SwitchPanel } from "@/components/nfl/switch-panel";
import { BoxScoreNotice, SeasonFallbackNotice } from "@/components/nfl/notice";
import { MetricList, metricText } from "@/components/nfl/metric-list";
import { MetricChart } from "@/components/nfl/metric-chart";
import { PercentileTable } from "@/components/nfl/percentile";
import { PercentileRadar } from "@/components/nfl/percentile-radar";
import { GroupedStatTable, StatLineTables } from "@/components/nfl/stat-table";
import { TeamMark } from "@/components/nfl/team-mark";
import {
  OutcomeChip,
  WeekLabel,
  shortDate,
  teamGame,
  teamIndex,
  type TeamGame,
} from "@/components/nfl/game-bits";
import {
  categoriesFor,
  keyStats,
  lineStats,
  metricLookup,
  playerLookup,
  recordedColumns,
  type Lookup,
  type StatRef,
} from "@/components/nfl/stat-columns";

const TABLE_VIEW = (
  <>
    <Table2 aria-hidden="true" />
    <span className="sr-only sm:not-sr-only">Table</span>
  </>
);
const CHART_VIEW = (
  <>
    <BarChart3 aria-hidden="true" />
    <span className="sr-only sm:not-sr-only">Chart</span>
  </>
);

/** Position columns that were recorded, or every recorded column for unlisted roles. */
function columnsFor(position: string, lookups: Lookup[]): StatRef[] {
  const listed = recordedColumns(lineStats(position), lookups);
  if (listed.length) return listed;
  return recordedColumns(
    categoriesFor(position, lookups).flatMap((category) =>
      category.columns.map((column) => ({ category, column })),
    ),
    lookups,
  );
}

type SeasonRow = {
  key: string;
  season: number;
  team: string | null;
  games: number | null;
  get: Lookup;
};
type GameRow = {
  key: string;
  entry: TeamGame | null;
  date: string;
  get: Lookup;
  played: boolean;
};

export function NflPlayerProfile({
  profile,
  teams,
  asOfDate,
  peers,
  chart,
}: {
  profile: Omit<PlayerProfile, "sources" | "careerRecord">;
  teams: NflTeam[];
  asOfDate?: string;
  /** Same-position distributions for the selected season; absent when unranked. */
  peers?: SpiderPeers | null;
  /** The club's chart color per theme; the clamped team color without it. */
  chart?: ThemeColor | null;
}) {
  const p = profile.player;
  const byId = teamIndex(teams);
  const team = p.team ? byId.get(p.team) : undefined;
  const season = metricLookup(profile.metrics);
  const career = metricLookup(profile.careerMetrics ?? []);
  const categories = categoriesFor(p.position, [season, career]);
  const key = keyStats(p.position);
  // A season with no ranked peers (one filled from a career record alone) has
  // values and nobody to rank them against: no percentile profile.
  const spider = peers?.players ? spiderAxes(p.summaryMetrics ?? [], peers) : [];
  const showSpider = spider.some((axis) => axis.display !== "—");
  const advanced = advancedMetrics(profile.metrics, p.position);
  const entry = contextMetrics(profile.metrics);

  const seasons: SeasonRow[] = [...(profile.seasonStats ?? [])]
    .sort((a, b) => b.season - a.season)
    .map((row) => ({
      key: String(row.season),
      season: row.season,
      team: row.team,
      games: row.games,
      get: playerLookup(row),
    }));
  const careerGames = seasons.reduce<number | null>(
    (sum, row) => (row.games === null ? sum : (sum ?? 0) + row.games),
    null,
  );
  const seasonColumns = columnsFor(
    p.position,
    seasons.map((row) => row.get),
  );

  const games = new Map(profile.games.map((game) => [game.id, game]));
  const statsByGame = new Map((profile.gameStats ?? []).map((row) => [row.gameId, row]));
  const logGames: NflGame[] = [...profile.games];
  for (const row of profile.gameStats ?? [])
    if (!games.has(row.gameId))
      logGames.push({
        id: row.gameId,
        season: row.season,
        week: 0,
        seasonType: "",
        date: row.date,
        awayTeam: "",
        homeTeam: "",
        awayScore: null,
        homeScore: null,
      });
  const log: GameRow[] = logGames
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .map((game) => {
      const stats = statsByGame.get(game.id);
      return {
        key: game.id,
        entry:
          p.team && (game.homeTeam === p.team || game.awayTeam === p.team)
            ? teamGame(game, p.team)
            : null,
        date: game.date,
        get: metricLookup(stats?.metrics ?? []),
        played: Boolean(stats),
      };
    })
    // Future fixtures belong to the team page; the log is what was played.
    .filter(
      (row) =>
        row.played ||
        row.entry?.game.completed ||
        (asOfDate ? row.date.slice(0, 10) < asOfDate : true),
    );
  const logColumns = columnsFor(
    p.position,
    log.map((row) => row.get),
  );

  const keyItems = (
    key.length ? key : [{ category: categories[0], column: categories[0]?.columns[0] }]
  )
    .filter((ref): ref is StatRef => Boolean(ref.category && ref.column))
    .map(({ category, column }) => ({
      key: `${category.id}-${column.id}`,
      label: column.short,
      title: column.label,
      value: formatStat(column.value(season), column.kind),
    }))
    .slice(0, 6);

  const peerLabel = peers ? SPIDER_GROUPS[peers.group].label : "";
  const sections = [
    { id: "overview", label: "Overview" },
    { id: "statistics", label: "Statistics" },
    ...(seasons.length ? [{ id: "career", label: "Career" }] : []),
    { id: "games", label: "Game log" },
  ];

  return (
    <div
      className={cn("team-surface flex flex-col gap-4", chart && "team-brand")}
      style={teamStyle(team, chart)}
    >
      <PageHeader
        breadcrumbs={[...sectionCrumbs("nfl", "players", p.season), { label: p.name }]}
        title={p.name}
        media={<EntityImage name={p.name} src={p.headshot} size="lg" kind="headshot" priority />}
        meta={
          <>
            <Badge variant="secondary">{p.position || "—"}</Badge>
            {p.jersey !== null && <span className="tabular-nums">#{p.jersey}</span>}
            {p.team ? (
              <TeamMark
                id={p.team}
                team={team}
                season={p.season}
                name="full"
                className="font-medium text-foreground"
              />
            ) : (
              <span>No team</span>
            )}
            <Bio
              items={[
                height(p.height),
                p.weight === null ? null : `${formatCount(p.weight)} lb`,
                p.college,
              ]}
            />
          </>
        }
        actions={
          <SeasonPicker
            pathname={`/nfl/players/${p.id}`}
            selected={p.season}
            seasons={profile.seasons}
          />
        }
      >
        <SeasonFallbackNotice value={profile.seasonFallback} />
        <BoxScoreNotice coverage={profile.coverage} />
      </PageHeader>
      <SectionBar sections={sections} label="Profile sections" />

      <Panel
        id="overview"
        title={`${p.season} season`}
        meta={`Regular season · ${formatCount(p.games)} GP`}
        info={
          showSpider && peers ? (
            <>
              Percentiles rank {p.name} among {peers.players} NFL {peerLabel} with a {p.season}{" "}
              regular-season game; 100 is best. Rate statistics need a minimum sample.
            </>
          ) : undefined
        }
        infoLabel="About percentiles"
      >
        <div
          className={
            showSpider
              ? "grid items-center gap-x-8 gap-y-5 md:grid-cols-[minmax(0,1fr)_16rem] xl:grid-cols-[minmax(0,19rem)_minmax(0,1fr)_17rem]"
              : "flex flex-col"
          }
        >
          <StatGrid
            items={keyItems}
            className={
              showSpider
                ? "grid-cols-2 self-start sm:grid-cols-3 md:col-span-2 xl:col-span-1 xl:grid-cols-2"
                : "grid-cols-[repeat(auto-fill,minmax(min(7rem,100%),1fr))]"
            }
          />
          {showSpider && peers && (
            <div className="flex min-w-0 flex-col gap-2">
              <h3 className="text-xs font-medium text-muted-foreground">
                Percentile vs {peers.players} {peerLabel}
              </h3>
              <PercentileTable
                axes={spider}
                label={`Percentile among NFL ${peerLabel}, ${p.season}`}
              />
            </div>
          )}
          {showSpider && <PercentileRadar axes={spider} label={`${p.name} percentile profile`} />}
        </div>
        {entry.length > 0 && (
          <p className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-3 text-xs text-muted-foreground">
            {entry.map((metric) => (
              <span key={`${metric.category}-${metric.key}`}>
                {metric.label || metric.key}{" "}
                <span className="font-medium text-foreground tabular-nums">
                  {metricText(metric)}
                </span>
              </span>
            ))}
          </p>
        )}
      </Panel>

      <SwitchPanel
        id="statistics"
        title="Statistics"
        label="Statistics scope"
        keepMounted
        info="Regular season. Career adds every recorded season; seasons without published box scores are missing, not zero."
        infoLabel="About these statistics"
        views={[
          {
            id: "season",
            label: String(p.season),
            content: categories.length ? (
              <div className="flex flex-col gap-4">
                <StatLineTables
                  categories={categories}
                  label={`${p.season} regular season`}
                  lines={[{ key: "season", label: String(p.season), get: season }]}
                />
                {advanced.length > 0 && (
                  <div className="flex flex-col gap-1">
                    <h3 className="text-xs font-semibold text-foreground">Advanced statistics</h3>
                    <MetricList metrics={advanced} label={`Advanced statistics, ${p.season}`} />
                  </div>
                )}
              </div>
            ) : (
              <Empty>No regular-season statistics recorded</Empty>
            ),
          },
          {
            id: "career",
            label: "Career",
            content: categories.length ? (
              <StatLineTables
                categories={categories}
                label="career regular season"
                lines={[{ key: "career", label: "Career", get: career }]}
              />
            ) : (
              <Empty>No career statistics recorded</Empty>
            ),
          },
        ]}
      />

      {seasons.length > 0 && (
        <SwitchPanel
          id="career"
          title="Career"
          meta={`${seasons.length} ${seasons.length === 1 ? "season" : "seasons"}`}
          label="Career view"
          views={[
            {
              id: "table",
              label: TABLE_VIEW,
              title: "Table",
              content: (
                <GroupedStatTable<SeasonRow>
                  label="Career by season, regular season"
                  stats={seasonColumns}
                  rows={seasons}
                  footer={[
                    {
                      key: "career",
                      season: 0,
                      team: null,
                      games: careerGames,
                      get: career,
                    },
                  ]}
                  lead={[
                    {
                      key: "season",
                      header: "Season",
                      className: "w-16",
                      cell: (row) =>
                        row.season ? (
                          <Link
                            href={`/nfl/players/${encodeURIComponent(p.id)}?season=${row.season}`}
                            className="inline-flex min-h-8 items-center font-medium tabular-nums hover:underline"
                            aria-current={row.season === p.season ? "page" : undefined}
                          >
                            {row.season}
                          </Link>
                        ) : (
                          "Career"
                        ),
                    },
                    {
                      key: "team",
                      header: "Team",
                      cell: (row) =>
                        row.team ? (
                          <TeamMark id={row.team} team={byId.get(row.team)} season={row.season} />
                        ) : row.season ? (
                          "—"
                        ) : null,
                    },
                    {
                      key: "gp",
                      header: (
                        <abbr title="Games played" className="no-underline">
                          GP
                        </abbr>
                      ),
                      numeric: true,
                      cell: (row) => formatCount(row.games),
                    },
                  ]}
                />
              ),
            },
            {
              id: "chart",
              label: CHART_VIEW,
              title: "Chart",
              content: (
                <MetricChart
                  label="Career"
                  series={[
                    {
                      key: "games",
                      label: "Games",
                      kind: "count" as const,
                      points: [...seasons].reverse().map((row) => ({
                        label: String(row.season),
                        value: row.games,
                      })),
                    },
                    ...seasonColumns.map(({ category, column }) => ({
                      key: `${category.id}-${column.id}`,
                      label: `${column.label}`,
                      kind: column.kind,
                      points: [...seasons].reverse().map((row) => ({
                        label: String(row.season),
                        value: column.value(row.get),
                      })),
                    })),
                  ].sort((a, b) => Number(a.key === "games") - Number(b.key === "games"))}
                />
              ),
            },
          ]}
        />
      )}

      <SwitchPanel
        id="games"
        title="Game log"
        meta={`${p.season} · ${log.filter((row) => row.played).length} played`}
        label="Game log view"
        info="Every appearance, preseason and playoffs included and marked. Season totals above are regular season only. Dates in UTC."
        infoLabel="About the game log"
        views={[
          {
            id: "table",
            label: TABLE_VIEW,
            title: "Table",
            content: log.length ? (
              <GroupedStatTable<GameRow>
                label={`${p.name} ${p.season} game log`}
                stats={logColumns}
                rows={log}
                rowClassName={(row) => (row.played ? undefined : "text-muted-foreground")}
                lead={[
                  {
                    key: "week",
                    header: "Week",
                    className: "w-20",
                    cell: (row) =>
                      row.entry ? (
                        <Link
                          href={gameHref(row.key)}
                          className="inline-flex min-h-8 items-center hover:underline"
                          title={shortDate(row.date, true)}
                        >
                          <WeekLabel game={row.entry.game} />
                        </Link>
                      ) : (
                        shortDate(row.date)
                      ),
                  },
                  {
                    key: "opp",
                    header: "Opp",
                    cell: (row) =>
                      row.entry ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-3 text-xs text-muted-foreground">
                            {row.entry.home ? "vs" : "@"}
                          </span>
                          <TeamMark
                            id={row.entry.opponent}
                            team={byId.get(row.entry.opponent)}
                            season={p.season}
                          />
                        </span>
                      ) : (
                        "—"
                      ),
                  },
                  {
                    key: "result",
                    header: "Result",
                    cell: (row) =>
                      row.entry?.outcome ? (
                        <Link
                          href={gameHref(row.key)}
                          className="inline-flex min-h-8 items-center gap-1.5 tabular-nums hover:underline"
                        >
                          <OutcomeChip outcome={row.entry.outcome} />
                          {formatCount(row.entry.for)}–{formatCount(row.entry.against)}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">
                          {row.played ? "—" : "No stats"}
                        </span>
                      ),
                  },
                ]}
              />
            ) : (
              <Empty>No games recorded for {p.season}</Empty>
            ),
          },
          {
            id: "chart",
            label: CHART_VIEW,
            title: "Chart",
            content: (
              <MetricChart
                label="Game log"
                series={logColumns.map(({ category, column }) => ({
                  key: `${category.id}-${column.id}`,
                  label: column.label,
                  kind: column.kind,
                  points: log
                    .filter((row) => row.played)
                    .map((row) => ({
                      label: row.entry
                        ? `${row.entry.game.seasonType === "REG" ? "" : `${row.entry.game.seasonType} `}W${row.entry.game.week}`
                        : shortDate(row.date),
                      value: column.value(row.get),
                    })),
                }))}
              />
            ),
          },
        ]}
      />
    </div>
  );
}

function Bio({ items }: { items: (string | null | undefined)[] }) {
  const shown = items.filter((item): item is string => Boolean(item));
  if (!shown.length) return null;
  return (
    <span className="flex w-full flex-wrap items-center gap-x-2">
      {shown.map((item, index) => (
        <span key={item} className="flex items-center gap-x-2">
          {index > 0 && <span aria-hidden="true">·</span>}
          {item}
        </span>
      ))}
    </span>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>;
}

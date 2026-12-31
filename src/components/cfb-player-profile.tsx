import type { ReactNode } from "react";
import { BarChart3, Table2 } from "lucide-react";
import { IntentLink as Link } from "@/components/intent-link";
import { PageHeader } from "@/components/layout/page-header";
import { SectionBar } from "@/components/layout/section-bar";
import { sectionCrumbs } from "@/components/layout/nav-config";
import { EntityImage } from "@/components/data/entity-image";
import { StatGrid } from "@/components/data/stat-grid";
import { Badge } from "@/components/ui/badge";
import { SeasonPicker } from "@/components/season-picker";
import { height } from "@/components/nfl-ui";
import { Panel } from "@/components/nfl/panel";
import { SwitchPanel } from "@/components/nfl/switch-panel";
import { MetricChart } from "@/components/nfl/metric-chart";
import { PercentileTable } from "@/components/nfl/percentile";
import { PercentileRadar } from "@/components/nfl/percentile-radar";
import { GroupedStatTable, StatLineTables } from "@/components/nfl/stat-table";
import { recordedColumns, type Lookup, type StatRef } from "@/components/nfl/stat-columns";
import { CfbEmpty, CfbNote } from "@/components/cfb-shared";
import { cfbPlayerHref, cfbTeamStyle } from "@/components/cfb-ui";
import type { ThemeColor } from "@/lib/football/team-colors";
import { cn } from "@/lib/utils";

import { CfbTeamMark } from "@/components/college/team-mark";
import {
  categoriesFor,
  cfbLookup,
  keyStats,
  lineStats,
  sumStats,
} from "@/components/college/stat-columns";
import { formatCfbStat, formatCount, formatStat } from "@/lib/format";
import { CFB_AXES, CFB_GROUP_LABELS, isCfbAxisKey, isCfbGroup } from "@/lib/cfb/metrics";
import type { SpiderAxis } from "@/lib/football/spider";
import type { CfbPlayerProfile } from "@/lib/cfb-types";

export const VIEW_ICONS = {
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

/** Meter labels fit one line on a phone; the abbreviation keeps the meaning. */
function meterLabel(label: string) {
  if (label.length <= 21) return label;
  if (label === "Rushing and receiving touchdowns") return "Scrimmage touchdowns";
  return label
    .replace(/ yards per game$/, " yds/game")
    .replace(/ per game$/, "/game")
    .replace(/ percentage$/, " %");
}

/** Stored percentile axes → chart axes. Unranked axes say why. */
export function spiderAxes(spider: CfbPlayerProfile["player"]["spider"]): SpiderAxis[] {
  return spider.flatMap((axis) => {
    if (!isCfbAxisKey(axis.key)) return [];
    const definition = CFB_AXES[axis.key];
    return [
      {
        key: axis.key,
        label: meterLabel(definition.label),
        short: definition.short,
        display: formatCfbStat(axis.value, definition.format),
        ...(axis.value !== null && definition.unit ? { unit: definition.unit } : {}),
        percentile: axis.percentile,
        note:
          axis.value === null
            ? "Not recorded"
            : axis.percentile === null
              ? (definition.minimum ?? "Too few peers to rank")
              : definition.higherIsBetter
                ? undefined
                : "Lower is better; the percentile is inverted",
      },
    ];
  });
}

/** Columns for a player's tables: the group's line, else everything recorded. */
export function playerColumns(group: string | null, lookups: Lookup[]): StatRef[] {
  const listed = group ? recordedColumns(lineStats(group), lookups) : [];
  if (listed.length) return listed;
  return recordedColumns(
    categoriesFor(group, lookups).flatMap((category) =>
      category.columns.map((column) => ({ category, column })),
    ),
    lookups,
  );
}

type SeasonRow = {
  key: string;
  season: number;
  teamId: string | null;
  team: string | null;
  games: number | null;
  get: Lookup;
};

function Bio({ items }: { items: (string | null | undefined)[] }) {
  const shown = items.filter((item): item is string => Boolean(item));
  if (!shown.length) return null;
  return <span className="w-full text-muted-foreground sm:w-auto">{shown.join(" · ")}</span>;
}

export function CfbPlayerProfile({
  profile,
  gameLog,
  chart,
}: {
  profile: CfbPlayerProfile;
  /** The streamed game log panel; the page supplies it inside its own Suspense boundary. */
  gameLog?: ReactNode;
  /** The club's chart color per theme; the clamped team color without it. */
  chart?: ThemeColor | null;
}) {
  const { player, season, team } = profile;
  const group = isCfbGroup(player.group) ? player.group : null;
  const labels = group ? CFB_GROUP_LABELS[group] : undefined;
  const axes = spiderAxes(player.spider);
  const showSpider = Boolean(labels) && axes.some((axis) => axis.display !== "—");
  const seasonGet = cfbLookup(player.stats);
  const careerStats = sumStats(profile.career.map((entry) => entry.stats));
  const careerGet = cfbLookup(careerStats);
  const seasonCategories = categoriesFor(group, [seasonGet]);
  const careerCategories = categoriesFor(group, [careerGet]);
  const seasons: SeasonRow[] = [...profile.career]
    .sort((a, b) => b.season - a.season)
    .map((entry) => ({
      key: String(entry.season),
      season: entry.season,
      teamId: entry.teamId,
      team: entry.team,
      games: entry.games || null,
      get: cfbLookup(entry.stats),
    }));
  const careerGames = seasons.reduce((sum, row) => sum + (row.games ?? 0), 0);
  const seasonColumns = playerColumns(
    group,
    seasons.map((row) => row.get),
  );
  const key = keyStats(group);
  const keyItems = (key.length ? key : seasonColumns.slice(0, 6))
    .map(({ category, column }) => ({
      key: `${category.id}-${column.id}`,
      label: column.short,
      title: column.label,
      value: formatStat(column.value(seasonGet), column.kind),
    }))
    .slice(0, 6);
  const sections = [
    { id: "overview", label: "Overview" },
    { id: "statistics", label: "Statistics" },
    ...(seasons.length ? [{ id: "career", label: "Career" }] : []),
    ...(gameLog ? [{ id: "games", label: "Game log" }] : []),
  ];
  return (
    <div
      className={cn("team-surface flex flex-col gap-4", chart && "team-brand")}
      style={cfbTeamStyle(team, chart)}
    >
      <PageHeader
        breadcrumbs={[...sectionCrumbs("college", "players", season), { label: player.name }]}
        title={player.name}
        media={
          <EntityImage
            name={player.name}
            src={player.headshot}
            size="lg"
            kind="headshot"
            priority
          />
        }
        meta={
          <>
            <Badge variant="secondary">{player.position ?? group ?? "—"}</Badge>
            {player.jersey !== null && <span className="tabular-nums">#{player.jersey}</span>}
            <CfbTeamMark
              team={{
                teamId: player.teamId,
                name: player.team,
                logo: team?.logo,
              }}
              season={season}
              linked={Boolean(team)}
              className="font-medium text-foreground"
            />
            {team && <span>{team.conference}</span>}
            <Bio
              items={[
                height(player.height),
                player.weight === null ? null : `${formatCount(player.weight)} lb`,
                player.classYear,
                player.hometown,
              ]}
            />
          </>
        }
        actions={
          <SeasonPicker
            pathname={`/college/players/${player.playerId}`}
            selected={season}
            seasons={profile.seasons}
          />
        }
      />
      <SectionBar sections={sections} label="Profile sections" />

      <Panel
        id="overview"
        title={`${season} season`}
        meta={`${formatCount(player.games)} of ${formatCount(player.teamGames)} games`}
        info={
          <>
            Totals from games with a box-score line, bowls and playoffs included.
            {showSpider && labels && (
              <>
                {" "}
                Percentiles rank {player.name} among {player.peers} FBS {labels.plural} with
                box-score production in {season}; 100 is best. Rate statistics need a minimum
                sample.
                {player.groupInferred &&
                  " The roster lists no position, so the group is inferred from production."}
              </>
            )}
          </>
        }
        infoLabel="About this season"
      >
        {keyItems.length || showSpider ? (
          <div
            className={
              showSpider
                ? "grid items-center gap-x-8 gap-y-5 md:grid-cols-[minmax(0,1fr)_16rem] xl:grid-cols-[minmax(0,19rem)_minmax(0,1fr)_17rem]"
                : "flex flex-col"
            }
          >
            {keyItems.length > 0 && (
              <StatGrid
                items={keyItems}
                className={
                  showSpider
                    ? "grid-cols-2 self-start sm:grid-cols-3 md:col-span-2 xl:col-span-1 xl:grid-cols-2"
                    : "grid-cols-[repeat(auto-fill,minmax(min(7rem,100%),1fr))]"
                }
              />
            )}
            {showSpider && labels && (
              <div className="flex min-w-0 flex-col gap-2">
                <h3 className="text-xs font-medium text-muted-foreground">
                  Percentile vs {player.peers} {labels.plural}
                </h3>
                <PercentileTable
                  axes={axes}
                  label={`Percentile rank among FBS ${labels.plural}, ${season}`}
                />
              </div>
            )}
            {showSpider && (
              <PercentileRadar axes={axes} label={`${player.name} percentile profile`} />
            )}
          </div>
        ) : (
          <CfbEmpty>
            {labels && !axes.length
              ? `Box scores record no statistics for ${labels.plural}`
              : "No box-score statistics this season"}
          </CfbEmpty>
        )}
      </Panel>

      <SwitchPanel
        id="statistics"
        title="Statistics"
        label="Statistics scope"
        keepMounted
        info="Season totals include bowls and playoffs. Career adds every available season; seasons that are not available are missing, not zero."
        infoLabel="About these statistics"
        views={[
          {
            id: "season",
            label: String(season),
            content: seasonCategories.length ? (
              <StatLineTables
                categories={seasonCategories}
                label={`${season} season`}
                lines={[{ key: "season", label: String(season), get: seasonGet }]}
              />
            ) : (
              <CfbEmpty>No statistics recorded in {season}</CfbEmpty>
            ),
          },
          {
            id: "career",
            label: "Career",
            content: careerCategories.length ? (
              <StatLineTables
                categories={careerCategories}
                label="career"
                lines={[{ key: "career", label: "Career", get: careerGet }]}
              />
            ) : (
              <CfbEmpty>No career statistics recorded</CfbEmpty>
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
          info="Available seasons only."
          infoLabel="About the career table"
          views={[
            {
              id: "table",
              label: VIEW_ICONS.table,
              title: "Table",
              content: (
                <GroupedStatTable<SeasonRow>
                  label="Career by season"
                  stats={seasonColumns}
                  rows={seasons}
                  footer={
                    seasons.length > 1
                      ? [
                          {
                            key: "career",
                            season: 0,
                            teamId: null,
                            team: null,
                            games: careerGames || null,
                            get: careerGet,
                          },
                        ]
                      : undefined
                  }
                  lead={[
                    {
                      key: "season",
                      header: "Season",
                      className: "w-16",
                      cell: (row) =>
                        row.season ? (
                          <Link
                            href={cfbPlayerHref(player.playerId, row.season)}
                            className="inline-flex min-h-8 items-center font-medium tabular-nums hover:underline aria-[current=page]:underline"
                            aria-current={row.season === season ? "page" : undefined}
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
                        row.teamId && row.team ? (
                          <CfbTeamMark
                            team={{ teamId: row.teamId, name: row.team }}
                            season={row.season}
                          />
                        ) : null,
                    },
                    {
                      key: "gp",
                      header: (
                        <abbr title="Games with a box-score line" className="no-underline">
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
              label: VIEW_ICONS.chart,
              title: "Chart",
              content: (
                <MetricChart
                  label="Career"
                  series={[
                    ...seasonColumns.map(({ category, column }) => ({
                      key: `${category.id}-${column.id}`,
                      label: column.label,
                      kind: column.kind,
                      points: [...seasons].reverse().map((row) => ({
                        label: String(row.season),
                        value: column.value(row.get),
                      })),
                    })),
                    {
                      key: "games",
                      label: "Games",
                      kind: "count" as const,
                      points: [...seasons].reverse().map((row) => ({
                        label: String(row.season),
                        value: row.games,
                      })),
                    },
                  ]}
                />
              ),
            },
          ]}
        />
      )}

      {gameLog}

      <CfbNote>
        Percentiles compare FBS players in the same position group and season; rate statistics
        require a minimum sample.
      </CfbNote>
    </div>
  );
}

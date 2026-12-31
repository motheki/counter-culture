import type { ReactNode } from "react";
import { IntentLink as Link } from "@/components/intent-link";
import { PageHeader } from "@/components/layout/page-header";
import { SectionBar } from "@/components/layout/section-bar";
import { sectionCrumbs } from "@/components/layout/nav-config";
import { EntityImage } from "@/components/data/entity-image";
import { formatCount } from "@/lib/format";
import { comparePlayers } from "@/components/nfl-order";
import type { GameProfile, NflTeam } from "@/lib/nfl-types";
import { NflGamePlays } from "@/components/nfl-game-plays";
import { INSIGHT_SECTIONS } from "@/components/game-insights-sections";
import { nflRound } from "@/components/nfl/playoffs";
import {
  gameStatus,
  matchupStyle,
  nflHref,
  playerHref,
  teamHref,
  teamName,
} from "@/components/nfl-ui";
import type { MatchupColors } from "@/lib/football/team-colors";
import { Panel } from "@/components/nfl/panel";
import { SwitchPanel } from "@/components/nfl/switch-panel";
import { GroupedStatTable } from "@/components/nfl/stat-table";
import { WeekLabel, kickoff } from "@/components/nfl/game-bits";
import {
  STAT_CATEGORIES,
  metricLookup,
  recordedColumns,
  type CategoryId,
  type Lookup,
} from "@/components/nfl/stat-columns";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

type Side = {
  id: string;
  score: number | null;
  team?: NflTeam;
  side: "Away" | "Home";
};

const UNITS: {
  unit: string;
  categories: { id: CategoryId; sort: string }[];
}[] = [
  {
    unit: "Offense",
    categories: [
      { id: "passing", sort: "att" },
      { id: "rushing", sort: "yds" },
      { id: "receiving", sort: "yds" },
    ],
  },
  { unit: "Defense", categories: [{ id: "defense", sort: "solo" }] },
  {
    unit: "Special teams",
    categories: [
      { id: "kicking", sort: "fga" },
      { id: "punting", sort: "punts" },
      { id: "returns", sort: "kryds" },
    ],
  },
];

/** Total yards and turnovers are sums of recorded parts; null when a part is missing. */
const sum =
  (...parts: ((get: Lookup) => number | null)[]) =>
  (get: Lookup) => {
    let total = 0;
    for (const part of parts) {
      const value = part(get);
      if (value === null) return null;
      total += value;
    }
    return total;
  };
const key = (name: string) => (get: Lookup) => get(name);
const COMPARISON: { label: string; value: (get: Lookup) => number | null }[] = [
  {
    label: "Total yards",
    value: sum(key("passingYards"), key("rushingYards")),
  },
  { label: "Passing yards", value: key("passingYards") },
  { label: "Rushing yards", value: key("rushingYards") },
  { label: "Completions", value: key("completions") },
  { label: "Rushing attempts", value: key("rushingAttempts") },
  { label: "Turnovers", value: sum(key("interceptions"), key("fumblesLost")) },
  { label: "Sacks taken", value: key("sacksTaken") },
  { label: "Sacks", value: key("sacks") },
  { label: "Tackles for loss", value: key("tacklesForLoss") },
  { label: "Passes defended", value: key("passesDefended") },
  { label: "Field goals made", value: key("fieldGoalsMade") },
  {
    label: "Return yards",
    value: sum(key("kickReturnYards"), key("puntReturnYards")),
  },
];

function nickname(name: string) {
  return name.split(" ").at(-1) ?? name;
}

type BoxRow = {
  key: string;
  get: Lookup;
  player?: GameProfile["playerStats"][number]["player"];
};

function TeamBox({
  name,
  rows,
  totals,
  season,
}: {
  name: string;
  rows: GameProfile["playerStats"];
  totals: Lookup;
  season: number;
}) {
  const players: BoxRow[] = rows.map(({ player, metrics }) => ({
    key: player.id,
    player,
    get: metricLookup(metrics),
  }));
  const units = UNITS.map(({ unit, categories }) => ({
    unit,
    tables: categories
      .map(({ id, sort }) => {
        const category = STAT_CATEGORIES[id];
        const sortColumn = category.columns.find((column) => column.id === sort)!;
        const listed = players
          .filter((row) =>
            category.columns.some((column) => {
              const value = column.value(row.get);
              return value !== null && value !== 0;
            }),
          )
          .sort(
            (a, b) =>
              (sortColumn.value(b.get) ?? -Infinity) - (sortColumn.value(a.get) ?? -Infinity),
          );
        return {
          category,
          listed,
          stats: recordedColumns(
            category.columns.map((column) => ({ category, column })),
            listed.map((row) => row.get),
          ),
        };
      })
      .filter((table) => table.listed.length > 0),
  })).filter((unit) => unit.tables.length > 0);
  if (!units.length)
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        No player statistics recorded for {name}
      </p>
    );
  return (
    <div className="flex flex-col gap-5">
      {units.map(({ unit, tables }) => (
        <section key={unit} aria-label={`${name} ${unit}`} className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold">{unit}</h3>
          {/* Tables flow into two balanced columns, so a short table (one
              passer) doesn't leave a gap beside a long one. A unit with one
              table keeps the full width. */}
          <div className={cn("gap-x-8", tables.length > 1 && "xl:columns-2")}>
            {tables.map(({ category, listed, stats }) => (
              <GroupedStatTable<BoxRow>
                key={category.id}
                label={`${name} ${category.label.toLowerCase()}`}
                stats={stats}
                rows={listed}
                groupHeader={false}
                containerClassName="mb-3 break-inside-avoid last:mb-0"
                footer={
                  stats.some(({ column }) => column.value(totals) !== null)
                    ? [{ key: "team", get: totals }]
                    : undefined
                }
                lead={[
                  {
                    key: "player",
                    header: category.label,
                    className: "w-40 min-w-36",
                    cell: (row) =>
                      row.player ? (
                        <Link
                          href={playerHref(row.player.id, season)}
                          className="inline-flex min-h-8 max-w-40 items-center gap-1.5 hover:underline"
                        >
                          <span className="truncate font-medium">{row.player.name}</span>
                          <span className="text-xs text-muted-foreground">
                            {row.player.position}
                          </span>
                        </Link>
                      ) : (
                        "Team"
                      ),
                  },
                ]}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function shareWidth(a: number | null, b: number | null) {
  if (a === null || b === null || a < 0 || b < 0) return null;
  return a + b === 0 ? 50 : (a / (a + b)) * 100;
}

function ComparisonTable({
  rows,
  away,
  home,
}: {
  rows: { label: string; away: number | null; home: number | null }[];
  away: string;
  home: string;
}) {
  return (
    <Table aria-label="Team comparison" stickyFirstColumn={false} className="table-fixed">
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead scope="col" className="w-16">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2 rounded-full bg-(--away-chart)" />
              {away}
            </span>
          </TableHead>
          <TableHead scope="col" className="text-center">
            <span className="sr-only">Statistic</span>
          </TableHead>
          <TableHead scope="col" numeric className="w-16">
            <span className="inline-flex items-center gap-1.5">
              {home}
              <span aria-hidden="true" className="size-2 rounded-full bg-(--home-chart)" />
            </span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const share = shareWidth(row.away, row.home);
          return (
            <TableRow key={row.label} className="hover:bg-transparent">
              <TableCell className="font-medium tabular-nums">{formatCount(row.away)}</TableCell>
              <TableHead scope="row" className="h-12 px-2 py-1.5 font-normal text-foreground">
                <span className="flex flex-col items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">{row.label}</span>
                  <span aria-hidden="true" className="flex h-1.5 w-full gap-0.5">
                    {share !== null && (
                      <>
                        <span
                          className="rounded-l-full bg-(--away-chart)"
                          style={{ width: `${share}%` }}
                        />
                        <span
                          className="rounded-r-full bg-(--home-chart)"
                          style={{ width: `${100 - share}%` }}
                        />
                      </>
                    )}
                  </span>
                </span>
              </TableHead>
              <TableCell numeric className="font-medium">
                {formatCount(row.home)}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

export function NflGameProfile({
  profile: p,
  insights,
  colors,
}: {
  profile: Omit<GameProfile, "sources">;
  /** Chart colors for the two clubs; the neutral pair without them. */
  colors?: MatchupColors | null;
  /** Win probability and betting panels, streamed separately. */
  insights?: ReactNode;
}) {
  const g = p.game;
  const round = nflRound(g);
  const sides: Side[] = [
    {
      id: g.awayTeam,
      score: g.awayScore,
      side: "Away",
      team: p.teams.find((t) => t.id === g.awayTeam),
    },
    {
      id: g.homeTeam,
      score: g.homeScore,
      side: "Home",
      team: p.teams.find((t) => t.id === g.homeTeam),
    },
  ];
  const [away, home] = sides;
  const winner =
    g.completed && away.score !== null && home.score !== null && away.score !== home.score
      ? away.score > home.score
        ? away.id
        : home.id
      : null;
  const awayName = teamName(away.id, p.teams);
  const homeName = teamName(home.id, p.teams);
  const totals = new Map(p.teamStats.map((stats) => [stats.teamId, metricLookup(stats.metrics)]));
  const empty: Lookup = () => null;
  const comparison = COMPARISON.map((row) => ({
    label: row.label,
    away: row.value(totals.get(away.id) ?? empty),
    home: row.value(totals.get(home.id) ?? empty),
  })).filter((row) => row.away !== null || row.home !== null);
  // Game projections carry the player's team at game time, including trades.
  const playerStats = [...p.playerStats].sort((a, b) => comparePlayers(a.player, b.player));
  const boxes = sides.map((side) => ({
    ...side,
    name: teamName(side.id, p.teams),
    rows: playerStats.filter(({ player }) => player.team === side.id),
  }));
  const unassigned = playerStats.filter(
    ({ player }) => !sides.some(({ id }) => id === player.team),
  );
  return (
    <div className="team-pair flex flex-col gap-4" style={matchupStyle(colors)}>
      <PageHeader
        breadcrumbs={[
          ...sectionCrumbs("nfl", "games", g.season),
          {
            label: `${away.team?.abbreviation ?? awayName} at ${home.team?.abbreviation ?? homeName}`,
          },
        ]}
        title={`${nickname(awayName)} at ${nickname(homeName)}`}
        actions={
          round && (
            <Link
              href={`${nflHref("games", g.season)}#playoffs`}
              className="inline-flex min-h-9 items-center text-sm font-medium underline-offset-4 hover:underline"
            >
              Playoff bracket
            </Link>
          )
        }
        meta={
          <>
            <WeekLabel game={g} round={round} />
            <span>{kickoff(g.date)}</span>
          </>
        }
      >
        <div
          id="score"
          className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 rounded-xl bg-card p-3 dotted-card sm:p-4"
        >
          {sides.map((side, index) => (
            <Link
              key={side.id}
              href={teamHref(side.id, g.season)}
              className={cn(
                "flex min-w-0 flex-col items-center gap-1 rounded-lg text-center hover:underline sm:flex-row sm:gap-3 sm:text-left",
                index === 1 && "col-start-3 row-start-1 sm:flex-row-reverse sm:text-right",
              )}
            >
              <EntityImage
                src={side.team?.logo}
                name={teamName(side.id, p.teams)}
                size="lg"
                kind="logo"
                decorative
              />
              <span className="flex min-w-0 flex-col">
                <span className="text-xs text-muted-foreground">{side.side}</span>
                <span className="truncate font-semibold sm:hidden">
                  {side.team?.abbreviation ?? teamName(side.id, p.teams)}
                </span>
                <span className="hidden truncate font-semibold sm:block">
                  {teamName(side.id, p.teams)}
                </span>
              </span>
            </Link>
          ))}
          <div className="col-start-2 row-start-1 flex flex-col items-center gap-0.5 px-1">
            <p
              className="flex items-baseline gap-3 text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl"
              aria-label={`${awayName} ${away.score ?? "no score"}, ${homeName} ${home.score ?? "no score"}`}
            >
              <span className={cn(winner && winner !== away.id && "text-muted-foreground")}>
                {formatCount(away.score)}
              </span>
              <span aria-hidden="true" className="text-lg text-muted-foreground">
                –
              </span>
              <span className={cn(winner && winner !== home.id && "text-muted-foreground")}>
                {formatCount(home.score)}
              </span>
            </p>
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {gameStatus(g)}
            </p>
          </div>
        </div>
      </PageHeader>
      <SectionBar
        label="Game sections"
        sections={[
          { id: "team-stats", label: "Team stats" },
          ...(insights ? INSIGHT_SECTIONS : []),
          { id: "player-box-score", label: "Box score" },
          { id: "play-by-play", label: "Plays" },
        ]}
      />
      <Panel
        id="team-stats"
        title="Team stats"
        info="Summed from recorded player box scores. Bars show each team's share of the combined value."
        infoLabel="About team stats"
      >
        {comparison.length ? (
          <div className="grid gap-x-8 lg:grid-cols-2">
            {[
              comparison.slice(0, Math.ceil(comparison.length / 2)),
              comparison.slice(Math.ceil(comparison.length / 2)),
            ]
              .filter((rows) => rows.length > 0)
              .map((rows, index) => (
                <ComparisonTable
                  key={index}
                  rows={rows}
                  away={away.team?.abbreviation ?? awayName}
                  home={home.team?.abbreviation ?? homeName}
                />
              ))}
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No team statistics recorded for this game
          </p>
        )}
      </Panel>
      {insights}
      <SwitchPanel
        id="player-box-score"
        title="Box score"
        label="Team"
        keepMounted
        info="Players with a recorded statistic in a category; team rows are totals."
        infoLabel="About the box score"
        views={[
          ...boxes.map((box) => ({
            id: box.id,
            label: (
              <>
                <EntityImage
                  decorative
                  src={box.team?.logo}
                  name={box.name}
                  size="xs"
                  kind="logo"
                />
                {box.team?.abbreviation ?? box.name}
              </>
            ),
            title: box.name,
            content: (
              <TeamBox
                name={box.name}
                rows={box.rows}
                totals={totals.get(box.id) ?? empty}
                season={g.season}
              />
            ),
          })),
          ...(unassigned.length
            ? [
                {
                  id: "unassigned",
                  label: "Other",
                  title: "Players without a team",
                  content: (
                    <TeamBox
                      name="Unassigned players"
                      rows={unassigned}
                      totals={empty}
                      season={g.season}
                    />
                  ),
                },
              ]
            : []),
        ]}
      />
      <NflGamePlays
        key={`${g.id}:${p.nextPlayCursor ?? "complete"}`}
        id={g.id}
        completed={g.completed}
        plays={p.plays}
        playCount={p.playCount}
        playDetailAvailable={p.playDetailAvailable}
        nextPlayCursor={p.nextPlayCursor}
      />
    </div>
  );
}

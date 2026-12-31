import type { Props } from "../../pages/index.server";
import { use, type ReactNode } from "react";
import { IntentLink as Link } from "@/components/intent-link";
import { ArrowRight } from "lucide-react";
import type { NflGame } from "@/lib/nfl-types";
import { leagueById, type LeagueId } from "@/components/layout/nav-config";
import { RankedList } from "@/components/data/ranked-list";
import { ScoreTiles } from "@/components/nfl/score-tiles";
import { gameWeekLabel, playerHref } from "@/components/nfl-ui";
import { cfbLogo, cfbPlayerHref, cfbWeekName } from "@/components/cfb-ui";
import { CfbScoreTiles } from "@/components/college/score-tiles";
import { formatCfbStat } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";

/** The same frame for both leagues: name and season, a snapshot, leaders, sections. */
function LeaguePanel({
  league,
  season,
  snapshotTitle,
  snapshot,
  leaders,
}: {
  league: LeagueId;
  season?: number;
  snapshotTitle: ReactNode;
  snapshot: ReactNode;
  leaders: ReactNode;
}) {
  const entry = leagueById(league);
  const sections = entry.sections.filter((section) => section.href !== entry.href);
  return (
    <section
      aria-labelledby={`${league}-panel`}
      className="flex min-w-0 flex-col gap-5 rounded-2xl dotted-card bg-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={`${league}-panel`} className="text-xl font-semibold tracking-tight">
          <Link
            href={entry.href}
            className="inline-flex min-h-11 items-center gap-2 hover:underline"
          >
            {entry.name}
            <ArrowRight aria-hidden="true" className="size-4 text-muted-foreground" />
          </Link>
        </h2>
        {season && <p className="text-sm text-muted-foreground">{season} season</p>}
      </div>
      <div className="grid min-w-0 gap-5 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-2">
          <h3 className="text-sm font-medium text-muted-foreground">{snapshotTitle}</h3>
          {snapshot}
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <h3 className="text-sm font-medium text-muted-foreground">Leaders</h3>
          {leaders}
        </div>
      </div>
      <nav aria-label={`${entry.label} sections`} className="mt-auto">
        <ul className="flex flex-wrap gap-2">
          {sections.map((section) => (
            <li key={section.id}>
              <Link
                href={section.href}
                className="inline-flex min-h-9 items-center rounded-full border dotted-edge px-3 text-sm font-medium hover:bg-accent"
              >
                {section.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </section>
  );
}

function Unavailable() {
  return <p className="py-6 text-sm text-muted-foreground">Data is temporarily unavailable.</p>;
}

const TILE_GRID = "grid-cols-2 sm:grid-cols-3 xl:grid-cols-2";

export function NflPanel({ nfl }: Pick<Props, "nfl">) {
  const { snapshot, teams } = use(nfl);
  if (!snapshot)
    return (
      <LeaguePanel league="nfl" snapshotTitle="Latest" snapshot={<Unavailable />} leaders={null} />
    );
  const { season } = snapshot;
  const byId = new Map(teams.map((team) => [team.id, team]));
  for (const game of snapshot.games)
    for (const side of [game.away, game.home])
      if (!byId.has(side.id))
        byId.set(side.id, {
          id: side.id,
          name: side.name,
          abbreviation: side.abbreviation ?? undefined,
          logo: side.logo,
          conference: null,
          division: null,
        });
  const games: NflGame[] = snapshot.games.map((game) => ({
    id: game.id,
    season,
    week: snapshot.week,
    seasonType: snapshot.seasonType,
    date: game.date,
    awayTeam: game.away.id,
    homeTeam: game.home.id,
    awayScore: game.awayScore,
    homeScore: game.homeScore,
    completed: true,
    status: game.status,
  }));
  return (
    <LeaguePanel
      league="nfl"
      season={season}
      snapshotTitle={gameWeekLabel(snapshot.seasonType, snapshot.week)}
      snapshot={
        games.length ? (
          <ScoreTiles games={games.slice(0, 6)} teams={[...byId.values()]} className={TILE_GRID} />
        ) : (
          <Unavailable />
        )
      }
      leaders={
        <RankedList
          ranked={false}
          label="NFL leaders"
          rows={snapshot.leaders.flatMap((category) =>
            category.rows.slice(0, 1).map((row) => ({
              key: category.key,
              name: row.name,
              href: playerHref(row.playerId, season),
              image: row.teamId ? (byId.get(row.teamId)?.logo ?? null) : null,
              imageKind: "logo" as const,
              detail: [category.label, row.team].filter(Boolean).join(" · "),
              value: formatCfbStat(row.value, category.format),
            })),
          )}
        />
      }
    />
  );
}

export function CollegePanel({ college }: Pick<Props, "college">) {
  const snapshot = use(college);
  if (!snapshot)
    return (
      <LeaguePanel
        league="college"
        snapshotTitle="Latest"
        snapshot={<Unavailable />}
        leaders={null}
      />
    );
  const { season } = snapshot;
  return (
    <LeaguePanel
      league="college"
      season={season}
      snapshotTitle={`${cfbWeekName(snapshot.seasonType, snapshot.week)} · FBS`}
      snapshot={
        snapshot.games.length ? (
          <CfbScoreTiles games={snapshot.games.slice(0, 6)} className={TILE_GRID} />
        ) : (
          <Unavailable />
        )
      }
      leaders={
        <RankedList
          ranked={false}
          label="College leaders"
          rows={snapshot.leaders.flatMap((category) =>
            category.rows.slice(0, 1).map((row) => ({
              key: category.key,
              name: row.name,
              href: cfbPlayerHref(row.playerId, season),
              image: cfbLogo(row.teamId),
              imageKind: "logo" as const,
              detail: `${category.label} · ${row.team}`,
              value: formatCfbStat(row.value, category.format),
            })),
          )}
        />
      }
    />
  );
}

export function PanelSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex h-[26rem] flex-col gap-4 rounded-2xl dotted-card bg-card p-5"
    >
      <Skeleton className="h-6 w-40" />
      <div className="grid flex-1 gap-4 xl:grid-cols-2">
        <Skeleton className="h-full" />
        <Skeleton className="h-full" />
      </div>
    </div>
  );
}

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { IntentLink as Link } from "@/components/intent-link";
import { Badge } from "@/components/ui/badge";
import { EntityImage } from "@/components/data/entity-image";
import { Panel } from "@/components/nfl/panel";
import { GroupedStatTable } from "@/components/nfl/stat-table";
import { recordedColumns, type Lookup } from "@/components/nfl/stat-columns";
import { CfbEmpty } from "@/components/cfb-shared";
import { cfbPlayerHref, cfbSectionHref, isCfbId } from "@/components/cfb-ui";
import { CfbTeamMark } from "@/components/college/team-mark";
import { cfbLookup, lineStats } from "@/components/college/stat-columns";
import { formatCount } from "@/lib/format";
import { CFB_GROUP_LABELS, isCfbGroup, type CfbGroup } from "@/lib/cfb/metrics";
import type { CfbBrowsePlayer, CfbSearch } from "@/lib/cfb-types";
import { cn } from "@/lib/utils";

export const BROWSE_PAGE_SIZE = 25;
export const MAX_BROWSE_PAGE = 40;

/** Validate the whole parameter before using it as a filter. A repeated
 * parameter arrives as an array and falls back to the unfiltered view. */
export function parseBrowseFilters(input: { group?: unknown; team?: unknown; page?: unknown }) {
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const rawGroup = text(input.group);
  const group: CfbGroup | "" = isCfbGroup(rawGroup) ? rawGroup : "";
  const team = text(input.team);
  const page = text(input.page);
  return {
    group,
    team: isCfbId(team) ? team : "",
    page: /^\d+$/.test(page) ? Math.min(MAX_BROWSE_PAGE, Math.max(1, Number(page))) : 1,
  };
}

export type TeamIndex = Map<string, { abbreviation: string | null; logo: string | null }>;

type Row = { key: string; get: Lookup; player: CfbBrowsePlayer; rank: number };

const pagerButton =
  "inline-flex size-9 items-center justify-center rounded-md border border-dotted border-input bg-background text-foreground shadow-xs hover:bg-accent";

/** One page of the season's players by production, with the group's stat line. */
export function CfbPlayersTable({
  players,
  season,
  group,
  page,
  hasMore,
  teams,
  team,
}: {
  players: CfbBrowsePlayer[];
  season: number;
  group: CfbGroup | "";
  page: number;
  hasMore: boolean;
  teams: TeamIndex;
  team: string;
}) {
  const offset = (page - 1) * BROWSE_PAGE_SIZE;
  const rows: Row[] = players.map((player, index) => ({
    key: player.playerId,
    get: cfbLookup(player.stats),
    player,
    rank: offset + index + 1,
  }));
  const stats = recordedColumns(
    lineStats(group || null),
    rows.map((row) => row.get),
  );
  const label = group ? CFB_GROUP_LABELS[group].plural : "players";
  const pageHref = (n: number) =>
    cfbSectionHref("players", season, {
      group,
      team,
      page: n > 1 ? n : undefined,
    });
  return (
    <Panel
      id="player-results"
      title={label.replace(/^./, (c) => c.toUpperCase())}
      meta={`${season} · by production`}
      info="FBS players with a box-score line, ordered by a season production score that weighs yards, touchdowns, tackles and kicks. Totals include bowls and playoffs."
      infoLabel="About the order"
      actions={
        <nav aria-label="Pages" className="flex items-center gap-1">
          <p className="mr-2 text-xs text-muted-foreground tabular-nums">
            {players.length
              ? `${formatCount(offset + 1)}–${formatCount(offset + players.length)}`
              : "No results"}
          </p>
          {page > 1 ? (
            <Link
              href={pageHref(page - 1)}
              preserveScroll
              aria-label="Previous page"
              className={pagerButton}
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
            </Link>
          ) : (
            <span aria-hidden="true" className={cn(pagerButton, "opacity-50 hover:bg-background")}>
              <ChevronLeft className="size-4" />
            </span>
          )}
          {hasMore ? (
            <Link
              href={pageHref(page + 1)}
              preserveScroll
              aria-label="Next page"
              className={pagerButton}
            >
              <ChevronRight aria-hidden="true" className="size-4" />
            </Link>
          ) : (
            <span aria-hidden="true" className={cn(pagerButton, "opacity-50 hover:bg-background")}>
              <ChevronRight className="size-4" />
            </span>
          )}
        </nav>
      }
    >
      {rows.length ? (
        <GroupedStatTable<Row>
          label={`College ${label}, ${season}`}
          stats={stats}
          rows={rows}
          lead={[
            {
              key: "player",
              header: "Player",
              className: "min-w-44",
              cell: (row) => (
                <span className="flex items-center gap-2">
                  <span className="w-6 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                    {row.rank}
                  </span>
                  <Link
                    href={cfbPlayerHref(row.player.playerId, season)}
                    className="inline-flex min-h-8 min-w-0 items-center gap-2 hover:underline"
                  >
                    <EntityImage
                      decorative
                      src={row.player.headshot}
                      name={row.player.name}
                      size="xs"
                      kind="headshot"
                    />
                    <span className="truncate font-medium">{row.player.name}</span>
                  </Link>
                  <span className="text-xs text-muted-foreground">
                    {row.player.position ?? row.player.group ?? ""}
                  </span>
                </span>
              ),
            },
            {
              key: "team",
              header: "Team",
              cell: (row) => (
                <CfbTeamMark
                  team={{
                    teamId: row.player.teamId,
                    name: row.player.team,
                    abbreviation: teams.get(row.player.teamId)?.abbreviation,
                    logo: teams.get(row.player.teamId)?.logo,
                  }}
                  season={season}
                  name="abbr"
                />
              ),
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
      ) : (
        <CfbEmpty>No players match these filters</CfbEmpty>
      )}
    </Panel>
  );
}

/** Name matches across the season: teams as chips, players as a list. */
export function CfbSearchResults({ result, query }: { result: CfbSearch; query: string }) {
  const { season } = result;
  const searched = query.length >= 2;
  return (
    <div className="flex flex-col gap-4" data-testid="cfb-search-results">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={cfbSectionHref("players", season)}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border dotted-edge bg-secondary px-3 text-xs font-medium hover:bg-accent"
          aria-label={`Clear search “${query}”`}
        >
          “{query}”
          <X aria-hidden="true" className="size-3.5" />
        </Link>
        {searched && (
          <span className="text-xs text-muted-foreground">
            {result.players.length} players · {result.teams.length} teams in {season}
          </span>
        )}
      </div>
      {!searched ? (
        <CfbEmpty>Type at least two letters of a name</CfbEmpty>
      ) : (
        <>
          {result.teams.length > 0 && (
            <Panel id="team-results" title="Teams" meta={String(result.teams.length)}>
              <ul className="flex flex-wrap gap-2">
                {result.teams.map((team) => (
                  <li key={team.teamId}>
                    <span className="inline-flex items-center gap-2 rounded-lg border dotted-edge px-2.5">
                      <CfbTeamMark team={team} season={season} size="sm" className="font-medium" />
                      <span className="text-xs text-muted-foreground">
                        {team.conference} · {team.subdivision.toUpperCase()}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel id="player-results" title="Players" meta={String(result.players.length)}>
            {result.players.length ? (
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(18rem,100%),1fr))] gap-x-6">
                {result.players.map((player) => (
                  <li
                    key={player.playerId}
                    className="flex min-h-11 items-center justify-between gap-3 border-b dotted-edge"
                  >
                    <Link
                      href={cfbPlayerHref(player.playerId, season)}
                      className="flex min-h-10 min-w-0 items-center gap-2 font-medium hover:underline"
                    >
                      <EntityImage
                        decorative
                        name={player.name}
                        src={player.headshot}
                        size="sm"
                        kind="headshot"
                      />
                      <span className="truncate">{player.name}</span>
                    </Link>
                    <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                      {player.position && <Badge variant="secondary">{player.position}</Badge>}
                      {player.team}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <CfbEmpty>
                No players named “{query}” in {season}
              </CfbEmpty>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}

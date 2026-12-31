"use client";
import { useEffect, useId, useState, useTransition } from "react";
import { IntentLink as Link } from "@/components/intent-link";
import { useRouter } from "@void/react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { NflTeam, PlayerSearchResult } from "@/lib/nfl-types";
import { useNflSearch } from "@/components/use-nfl-search";
import { PAGE_SIZE, POSITIONS } from "@/components/nfl-ui";
import { PlayerStatsTable } from "@/components/nfl/player-table";
import { Button } from "@/components/ui/button";
import { FilterSelect, FilterSelectOption } from "@/components/ui/filter-select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCount } from "@/lib/format";

function href(params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params))
    if (value !== undefined && value !== "") search.set(key, String(value));
  const query = search.toString();
  return `/nfl/players${query ? `?${query}` : ""}`;
}

function Filter({
  label,
  value,
  onChange,
  children,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <FilterSelect
        id={id}
        value={value}
        onValueChange={onChange}
        className="w-full min-w-0 gap-1 px-2.5 whitespace-nowrap sm:px-3 [&>span]:truncate"
      >
        {children}
      </FilterSelect>
    </div>
  );
}

export function NflExplorer({
  initial,
  initialQuery = "",
  initialPosition = "",
  initialTeam = "",
  seasons,
  season,
  teams = [],
}: {
  initial: PlayerSearchResult;
  initialQuery?: string;
  initialPosition?: string;
  initialTeam?: string;
  seasons: number[];
  season?: number;
  teams?: NflTeam[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [position, setPosition] = useState(initialPosition);
  const [team, setTeam] = useState(initialTeam);
  const [offset, setOffset] = useState(0);
  const { result, loading, error, retry } = useNflSearch(
    { query: initialQuery, position, team, season, offset },
    initial,
  );
  // Filters live in the URL without a navigation, so Back and shared links keep them.
  useEffect(() => {
    const next = href({ season, q: initialQuery, position, team });
    if (`${location.pathname}${location.search}` !== next)
      history.replaceState(history.state, "", next);
  }, [season, initialQuery, position, team]);
  const total = result?.total ?? 0;
  const shownSeason = season ?? result?.players[0]?.season;
  const pager = (
    <div className="flex items-center gap-1">
      <p
        role="status"
        aria-live="polite"
        className="mr-2 text-xs text-muted-foreground tabular-nums"
      >
        {loading
          ? "Searching…"
          : total
            ? `${formatCount(offset + 1)}–${formatCount(offset + (result?.players.length ?? 0))} of ${formatCount(total)}`
            : "No results"}
      </p>
      <Button
        variant="outline"
        size="icon-sm"
        aria-label="Previous"
        className="size-9"
        disabled={offset === 0 || loading}
        onClick={() => setOffset((n) => Math.max(0, n - PAGE_SIZE))}
      >
        <ChevronLeft aria-hidden="true" />
      </Button>
      <Button
        variant="outline"
        size="icon-sm"
        aria-label="Next"
        className="size-9"
        disabled={!result?.hasMore || loading || offset >= 4000}
        onClick={() => setOffset((n) => n + PAGE_SIZE)}
      >
        <ChevronRight aria-hidden="true" />
      </Button>
    </div>
  );
  return (
    <section
      id="player-explorer"
      aria-label="Player explorer"
      data-slot="card"
      className="flex min-w-0 flex-col gap-3 rounded-xl bg-card p-3 dotted-card sm:p-4"
    >
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_5.75rem] gap-2 sm:grid-cols-[10rem_14rem_7.5rem]">
        <Filter
          label="Position"
          value={position}
          onChange={(value) => {
            setPosition(value);
            setOffset(0);
          }}
        >
          <FilterSelectOption value="">All positions</FilterSelectOption>
          {POSITIONS.map((p) => (
            <FilterSelectOption key={p} value={p}>
              {p}
            </FilterSelectOption>
          ))}
        </Filter>
        {teams.length > 1 && (
          <Filter
            label="Team"
            value={team}
            onChange={(value) => {
              setTeam(value);
              setOffset(0);
            }}
          >
            <FilterSelectOption value="">All teams</FilterSelectOption>
            {[...teams]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((item) => (
                <FilterSelectOption key={item.id} value={item.id}>
                  {item.name}
                </FilterSelectOption>
              ))}
          </Filter>
        )}
        <Filter
          label="Season"
          value={String(season ?? "")}
          onChange={(value) =>
            startTransition(async () => {
              await router.visit(href({ season: value, position, team }), { resolveOn: "data" });
            })
          }
        >
          {[...new Set([...(season ? [season] : []), ...seasons])]
            .sort((a, b) => b - a)
            .map((year) => (
              <FilterSelectOption key={year} value={year}>
                {year}
              </FilterSelectOption>
            ))}
        </Filter>
      </div>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2 max-sm:justify-end">
        {initialQuery ? (
          <Link
            href={href({ season, position, team })}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border dotted-edge bg-secondary px-3 text-xs font-medium hover:bg-accent"
            aria-label={`Clear search “${initialQuery}”`}
          >
            “{initialQuery}”
            <X aria-hidden="true" className="size-3.5" />
          </Link>
        ) : (
          <span className="hidden text-xs text-muted-foreground sm:inline">
            {position || "All positions"} · {shownSeason} regular season
          </span>
        )}
        {pager}
      </div>
      <div id="player-results" aria-busy={loading || pending} className="min-h-72">
        {loading ? (
          <>
            <p role="status" className="sr-only">
              Searching players…
            </p>
            <div className="flex flex-col gap-1" aria-hidden="true">
              {Array.from({ length: 8 }, (_, index) => (
                <Skeleton key={index} className="h-10 w-full" />
              ))}
            </div>
          </>
        ) : error ? (
          <div className="flex flex-col items-center gap-3 py-10 text-sm text-muted-foreground">
            Search is temporarily unavailable
            <Button variant="outline" size="sm" onClick={retry}>
              Retry search
            </Button>
          </div>
        ) : result?.players.length && shownSeason ? (
          <PlayerStatsTable
            players={result.players}
            season={shownSeason}
            teams={teams}
            position={position || null}
            showTeam
            label="Players"
          />
        ) : (
          <p className="py-10 text-center text-sm text-muted-foreground">
            No players match these filters
          </p>
        )}
      </div>
    </section>
  );
}

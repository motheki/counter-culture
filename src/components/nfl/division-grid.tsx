import { IntentLink as Link } from "@/components/intent-link";
import { EntityImage } from "@/components/data/entity-image";
import { teamHref } from "@/components/nfl-ui";
import { formatCount } from "@/lib/format";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { type divisionStandings, formatRecord3, played, signed } from "@/components/nfl/standings";
import { cn } from "@/lib/utils";

function nickname(name: string) {
  return name.split(" ").at(-1) ?? name;
}

/**
 * Every club in its division, in standing order: logo, record and point
 * differential at a glance. Conferences read as two rows of four.
 */
export function DivisionGrid({
  tables,
  season,
  compact = false,
  headingLevel = 2,
}: {
  tables: ReturnType<typeof divisionStandings>;
  season: number;
  /** Record and differential only, for overview pages. */
  compact?: boolean;
  headingLevel?: 2 | 3;
}) {
  const Heading = `h${headingLevel}` as "h2" | "h3";
  return (
    <div
      className={cn("grid gap-3 md:grid-cols-2", compact ? "xl:grid-cols-4" : "2xl:grid-cols-4")}
    >
      {tables.map((table) => (
        <section
          key={table.division}
          aria-labelledby={`division-${table.division.replace(/\W+/g, "-")}`}
          data-slot="card"
          className="flex min-w-0 flex-col gap-1 rounded-xl bg-card px-3 pt-2.5 pb-1 dotted-card"
        >
          <Heading
            id={`division-${table.division.replace(/\W+/g, "-")}`}
            className="text-sm font-semibold"
          >
            {table.division}
          </Heading>
          <Table aria-label={`${table.division} standings`} stickyFirstColumn={false}>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead scope="col" className="h-7">
                  Team
                </TableHead>
                <TableHead scope="col" numeric className="h-7">
                  <abbr title="Wins-losses-ties" className="no-underline">
                    W-L
                  </abbr>
                </TableHead>
                {!compact && (
                  <>
                    <TableHead scope="col" numeric className="h-7">
                      <abbr title="Points for" className="no-underline">
                        PF
                      </abbr>
                    </TableHead>
                    <TableHead scope="col" numeric className="h-7">
                      <abbr title="Points against" className="no-underline">
                        PA
                      </abbr>
                    </TableHead>
                  </>
                )}
                <TableHead scope="col" numeric className="h-7">
                  <abbr title="Point differential" className="no-underline">
                    DIFF
                  </abbr>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {table.teams.map((row) => {
                const games = played(row.overall);
                const diff = row.pointsFor - row.pointsAgainst;
                return (
                  <TableRow key={row.team.id}>
                    <TableHead scope="row" className="h-11 w-full font-normal">
                      <Link
                        href={teamHref(row.team.id, season)}
                        className="flex min-h-10 min-w-0 items-center gap-2 text-sm font-medium text-foreground hover:underline"
                      >
                        <EntityImage
                          decorative
                          src={row.team.logo}
                          name={row.team.name}
                          size="sm"
                          kind="logo"
                        />
                        <span className="truncate">
                          {compact ? (
                            nickname(row.team.name)
                          ) : (
                            <>
                              <span className="sm:hidden">{nickname(row.team.name)}</span>
                              <span className="hidden sm:inline 2xl:hidden">{row.team.name}</span>
                              <span className="hidden 2xl:inline">{nickname(row.team.name)}</span>
                            </>
                          )}
                        </span>
                      </Link>
                    </TableHead>
                    <TableCell numeric className="h-11 font-medium">
                      {formatRecord3(row.overall)}
                    </TableCell>
                    {!compact && (
                      <>
                        <TableCell numeric className="h-11 text-muted-foreground">
                          {games ? formatCount(row.pointsFor) : "—"}
                        </TableCell>
                        <TableCell numeric className="h-11 text-muted-foreground">
                          {games ? formatCount(row.pointsAgainst) : "—"}
                        </TableCell>
                      </>
                    )}
                    <TableCell
                      numeric
                      className={cn(
                        "h-11",
                        diff > 0 && games ? "font-medium" : "text-muted-foreground",
                      )}
                    >
                      {games ? signed(diff) : "—"}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </section>
      ))}
    </div>
  );
}

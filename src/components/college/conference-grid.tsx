import { IntentLink as Link } from "@/components/intent-link";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCount, formatRecord, MISSING } from "@/lib/format";
import { signed } from "@/components/nfl/standings";
import { CfbTeamMark } from "@/components/college/team-mark";
import type { CfbConference, CfbRecord } from "@/lib/cfb-types";
import { cn } from "@/lib/utils";

export const conferenceId = (name: string) =>
  `conf-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}`;
const record = (r: CfbRecord) => formatRecord(r.wins, r.losses, r.ties);
const played = (r: CfbRecord) => r.wins + r.losses + r.ties;

/**
 * Every conference in standings order: logo, rank and records at a glance.
 * `limit` condenses each card to its leaders and links to the full table.
 */
export function ConferenceGrid({
  conferences,
  season,
  compact = false,
  limit,
  moreHref,
  headingLevel = 2,
}: {
  conferences: (CfbConference & { total?: number })[];
  season: number;
  /** Records only, for the overview. */
  compact?: boolean;
  limit?: number;
  /** Where "all teams" goes; the conference anchor is appended. */
  moreHref?: string;
  headingLevel?: 2 | 3;
}) {
  const Heading = `h${headingLevel}` as "h2" | "h3";
  return (
    <div
      className={cn(
        "grid items-start gap-3 md:grid-cols-2",
        compact ? "xl:grid-cols-4" : "2xl:grid-cols-3",
      )}
    >
      {conferences.map((conference) => {
        const id = conferenceId(conference.name);
        const rows = limit ? conference.teams.slice(0, limit) : conference.teams;
        const total = conference.total ?? conference.teams.length;
        const hidden = total - rows.length;
        return (
          <section
            key={conference.name}
            id={compact ? undefined : id}
            aria-labelledby={`${id}-title`}
            data-slot="card"
            className="page-section flex min-w-0 flex-col gap-1 rounded-xl bg-card px-3 pt-2.5 pb-1 dotted-card"
          >
            <Heading id={`${id}-title`} className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-semibold">{conference.name}</span>
              <span className="text-xs font-normal text-muted-foreground tabular-nums">
                {total} teams
              </span>
            </Heading>
            <Table aria-label={`${conference.name} standings`} stickyFirstColumn={false}>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead scope="col" className="h-7">
                    Team
                  </TableHead>
                  <TableHead scope="col" numeric className="h-7">
                    <abbr title="Conference record" className="no-underline">
                      CONF
                    </abbr>
                  </TableHead>
                  <TableHead scope="col" numeric className="h-7">
                    <abbr
                      title="Overall record, bowls and playoffs included"
                      className="no-underline"
                    >
                      W-L
                    </abbr>
                  </TableHead>
                  {!compact && (
                    <>
                      <TableHead scope="col" numeric className="hidden h-7 sm:table-cell">
                        <abbr title="Points for" className="no-underline">
                          PF
                        </abbr>
                      </TableHead>
                      <TableHead scope="col" numeric className="hidden h-7 sm:table-cell">
                        <abbr title="Points against" className="no-underline">
                          PA
                        </abbr>
                      </TableHead>
                      <TableHead scope="col" numeric className="h-7">
                        <abbr title="Point differential" className="no-underline">
                          DIFF
                        </abbr>
                      </TableHead>
                    </>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((team) => {
                  const games = played(team.overall);
                  const diff = team.pointsFor - team.pointsAgainst;
                  return (
                    <TableRow key={team.teamId}>
                      <TableHead
                        scope="row"
                        className="h-10 w-full max-w-0 font-normal whitespace-normal"
                      >
                        <CfbTeamMark
                          team={team}
                          season={season}
                          size="sm"
                          wrap
                          className="max-w-full py-1 text-sm font-medium text-foreground"
                        />
                      </TableHead>
                      <TableCell numeric className="h-10 font-medium">
                        {record(team.conferenceRecord)}
                      </TableCell>
                      <TableCell numeric className="h-10">
                        {record(team.overall)}
                      </TableCell>
                      {!compact && (
                        <>
                          <TableCell
                            numeric
                            className="hidden h-10 text-muted-foreground sm:table-cell"
                          >
                            {games ? formatCount(team.pointsFor) : MISSING}
                          </TableCell>
                          <TableCell
                            numeric
                            className="hidden h-10 text-muted-foreground sm:table-cell"
                          >
                            {games ? formatCount(team.pointsAgainst) : MISSING}
                          </TableCell>
                          <TableCell
                            numeric
                            className={cn(
                              "h-10",
                              diff > 0 && games ? "font-medium" : "text-muted-foreground",
                            )}
                          >
                            {games ? signed(diff) : MISSING}
                          </TableCell>
                        </>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            {hidden > 0 && moreHref && (
              <Link
                href={`${moreHref}#${id}`}
                className="inline-flex min-h-9 items-center text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
              >
                {hidden} more
              </Link>
            )}
          </section>
        );
      })}
    </div>
  );
}

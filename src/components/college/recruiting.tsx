import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CfbTeamMark } from "@/components/college/team-mark";
import { formatCount, MISSING } from "@/lib/format";
import type { CfbProspect, CfbRecruitTeam } from "@/lib/cfb-types";

const decimal = (value: number | null) => (value === null ? MISSING : value.toFixed(2));
const STATUS: Record<CfbProspect["status"], string> = {
  enrolled: "Enrolled",
  signed: "Signed",
  committed: "Committed",
  uncommitted: "Uncommitted",
};

function Stars({ stars }: { stars: number | null }) {
  if (stars === null) return <>{MISSING}</>;
  return (
    <span title={`${stars}-star`} className="whitespace-nowrap">
      <span aria-hidden="true">{"★".repeat(stars)}</span>
      <span className="sr-only">{stars} stars</span>
    </span>
  );
}

function Team({
  name,
  teamId,
  season,
}: {
  name: string;
  teamId: string | null;
  season: number | null;
}) {
  return (
    <CfbTeamMark
      team={{ teamId: teamId ?? "", name }}
      season={season ?? 0}
      linked={teamId !== null && season !== null}
      size="sm"
      className="max-w-full font-medium"
    />
  );
}

/** On3 team class rankings. `season` is the season team links open. */
export function RecruitingClassTable({
  teams,
  year,
  season,
}: {
  teams: CfbRecruitTeam[];
  year: number;
  season: number | null;
}) {
  return (
    <Table aria-label={`${year} team recruiting rankings`}>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead scope="col" numeric className="w-8 pr-2">
            #
          </TableHead>
          <TableHead scope="col">Team</TableHead>
          <TableHead scope="col" numeric>
            Commits
          </TableHead>
          <TableHead scope="col" numeric className="hidden sm:table-cell">
            5★
          </TableHead>
          <TableHead scope="col" numeric className="hidden sm:table-cell">
            4★
          </TableHead>
          <TableHead scope="col" numeric className="hidden sm:table-cell">
            3★
          </TableHead>
          <TableHead scope="col" numeric className="hidden md:table-cell">
            <abbr title="Average prospect rating" className="no-underline">
              Avg
            </abbr>
          </TableHead>
          <TableHead scope="col" numeric>
            Score
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {teams.map((team) => (
          <TableRow key={`${team.rank}-${team.name}`}>
            <TableCell numeric className="h-10 pr-2 font-semibold">
              {team.rank ?? MISSING}
            </TableCell>
            <TableCell className="h-10 max-w-0 min-w-36 overflow-hidden">
              <Team name={team.name} teamId={team.teamId} season={season} />
            </TableCell>
            <TableCell numeric className="h-10">
              {formatCount(team.commits)}
            </TableCell>
            <TableCell numeric className="hidden h-10 sm:table-cell">
              {formatCount(team.fiveStars)}
            </TableCell>
            <TableCell numeric className="hidden h-10 sm:table-cell">
              {formatCount(team.fourStars)}
            </TableCell>
            <TableCell numeric className="hidden h-10 sm:table-cell">
              {formatCount(team.threeStars)}
            </TableCell>
            <TableCell numeric className="hidden h-10 md:table-cell">
              {decimal(team.averageRating)}
            </TableCell>
            <TableCell numeric className="h-10 font-medium">
              {decimal(team.score)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** On3 Consensus prospect rankings, with each prospect's commitment. */
export function ProspectTable({
  prospects,
  year,
  season,
  showCommit = true,
  label,
}: {
  prospects: CfbProspect[];
  year: number;
  season: number | null;
  showCommit?: boolean;
  label?: string;
}) {
  return (
    <Table aria-label={label ?? `${year} top prospects`}>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead scope="col" numeric className="w-8 pr-2">
            #
          </TableHead>
          <TableHead scope="col">Player</TableHead>
          <TableHead scope="col">Pos</TableHead>
          <TableHead scope="col" className="hidden md:table-cell">
            Hometown
          </TableHead>
          <TableHead scope="col" className="hidden sm:table-cell">
            Stars
          </TableHead>
          <TableHead scope="col" numeric className="hidden sm:table-cell">
            Rating
          </TableHead>
          <TableHead scope="col" className="hidden lg:table-cell">
            Ht / Wt
          </TableHead>
          {showCommit && <TableHead scope="col">Commitment</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {prospects.map((prospect) => (
          <TableRow key={`${prospect.rank}-${prospect.name}`}>
            <TableCell numeric className="h-10 pr-2 font-semibold">
              {prospect.rank ?? MISSING}
            </TableCell>
            <TableCell className="h-10 font-medium whitespace-nowrap">
              {prospect.name}
              {prospect.highSchool && (
                <span className="block text-xs font-normal text-muted-foreground">
                  {prospect.highSchool}
                </span>
              )}
            </TableCell>
            <TableCell className="h-10">{prospect.position ?? MISSING}</TableCell>
            <TableCell className="hidden h-10 text-muted-foreground md:table-cell">
              {prospect.hometown ?? MISSING}
            </TableCell>
            <TableCell className="hidden h-10 sm:table-cell">
              <Stars stars={prospect.stars} />
            </TableCell>
            <TableCell numeric className="hidden h-10 sm:table-cell">
              {decimal(prospect.rating)}
            </TableCell>
            <TableCell className="hidden h-10 whitespace-nowrap text-muted-foreground lg:table-cell">
              {[prospect.height, prospect.weight && `${prospect.weight} lb`]
                .filter(Boolean)
                .join(" · ") || MISSING}
            </TableCell>
            {showCommit && (
              <TableCell className="h-10 max-w-0 min-w-32 overflow-hidden">
                {prospect.commit ? (
                  <Team
                    name={prospect.commit.name}
                    teamId={prospect.commit.teamId}
                    season={season}
                  />
                ) : (
                  <span className="text-muted-foreground">{STATUS[prospect.status]}</span>
                )}
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** One team's ranking and commits among the nationally ranked prospects. */
export function TeamRecruiting({
  teamName,
  year,
  entry,
  commits,
  prospectCount,
  season,
}: {
  teamName: string;
  year: number;
  entry: CfbRecruitTeam | undefined;
  commits: CfbProspect[];
  prospectCount: number;
  season: number;
}) {
  const items = entry
    ? [
        {
          label: "Class rank",
          value: entry.rank === null ? MISSING : `#${entry.rank}`,
        },
        { label: "Commits", value: formatCount(entry.commits) },
        {
          label: "5★ / 4★ / 3★",
          value: [entry.fiveStars, entry.fourStars, entry.threeStars].map(formatCount).join(" / "),
        },
        { label: "Score", value: decimal(entry.score) },
      ]
    : [];
  return (
    <section
      id="recruiting"
      aria-labelledby="recruiting-title"
      data-slot="card"
      className="page-section flex min-w-0 flex-col gap-3 rounded-xl bg-card p-3 text-sm text-card-foreground dotted-card sm:p-4"
    >
      <div className="flex min-h-9 flex-wrap items-center gap-x-2">
        <h2 id="recruiting-title" className="text-base leading-tight font-semibold tracking-tight">
          Recruiting
        </h2>
        <span className="text-xs whitespace-nowrap text-muted-foreground">Class of {year}</span>
      </div>
      {items.length > 0 && (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {items.map((item) => (
            <div key={item.label} className="flex flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">{item.label}</dt>
              <dd className="text-lg font-semibold tabular-nums">{item.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {commits.length > 0 ? (
        <ProspectTable
          prospects={commits}
          year={year}
          season={season}
          showCommit={false}
          label={`${teamName} commits among the top ${prospectCount} prospects`}
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          No commits among the top {prospectCount} prospects
        </p>
      )}
    </section>
  );
}

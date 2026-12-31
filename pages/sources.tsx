import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Short attribution only: who published the data, never how it reaches us. */
const ATTRIBUTION = [
  "NFL data from nflverse",
  "NFL and college football data from ESPN",
  "NFL career statistics before 1993 from NFL.com",
  "College football data from cfbfastR",
  "College recruiting data from On3",
] as const;

export default function SourcesPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <PageHeader title="Data sources" />
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Attribution</h2>
          </CardTitle>
          <CardDescription>Credit to the publishers of the data shown here.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 text-sm leading-relaxed">
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {ATTRIBUTION.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="text-muted-foreground">
            Team logos, player images, and trademarks belong to their respective owners. Counter
            Culture is independent and is not affiliated with the NFL, the NCAA, ESPN, nflverse,
            cfbfastR, or On3.
          </p>
        </CardContent>
      </Card>
      <Card id="methodology">
        <CardHeader>
          <CardTitle>
            <h2>How to read the statistics</h2>
          </CardTitle>
          <CardDescription>
            Every result has a season, a metric, and a defined scope.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 text-sm leading-relaxed">
          <p>
            A dash means a value is unavailable, not zero. Regular season and postseason stay
            separate, and career totals cover only the seasons shown.
          </p>
          <p>
            Scores and statistics are published records, not a live feed, and can change after
            corrections. Dates and times are shown in UTC.
          </p>
          <p>
            Win probabilities and betting lines are shown as published for each game and are not
            advice.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

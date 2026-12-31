import { IntentLink as Link } from "@/components/intent-link";
import { PageHeader } from "@/components/layout/page-header";
import { Section } from "@/components/layout/section";
import { SuggestionRow } from "@/components/search/suggestion-row";
import { searchPageHref } from "@/components/search/suggest";
import { LEAGUES } from "@/components/search/leagues";
import type { Props } from "./search.server";

export default function SearchPage(props: Props) {
  const { query, suggestions, failed } = props;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Search"
        meta={
          query
            ? `Players and teams matching “${query}”`
            : "Search players and teams from the header, or press / anywhere."
        }
      />
      {failed ? (
        <p className="text-sm text-muted-foreground">Search is unavailable right now.</p>
      ) : (
        query &&
        LEAGUES.map((league) => {
          const rows = suggestions.filter((s) => s.league === league.id);
          return (
            <Section
              key={league.id}
              title={league.label}
              actions={
                <Link
                  href={searchPageHref(query, league.id)}
                  className="text-sm text-muted-foreground hover:text-foreground hover:underline"
                >
                  {league.more}
                </Link>
              }
            >
              {rows.length ? (
                <ul className="flex flex-col divide-y divide-border rounded-lg dotted-card bg-card">
                  {rows.map((s) => (
                    <li key={`${s.kind}:${s.id}`}>
                      <Link
                        href={s.href}
                        className="flex min-h-12 items-center gap-3 px-3 py-2 hover:bg-accent"
                      >
                        <SuggestionRow suggestion={s} showLeague={false} />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No matching players or teams</p>
              )}
            </Section>
          );
        })
      )}
    </div>
  );
}

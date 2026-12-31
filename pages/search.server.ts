import { defineHandler, defineHead, type InferProps } from "void";
import { DEFAULT_SUGGEST_LIMIT, MAX_SUGGEST_QUERY, type Suggestion } from "@/lib/football/search";
import { getSuggestions } from "@/lib/search-server";
import { LEAGUES } from "@/components/search/leagues";
import { isSuggestion } from "@/components/search/suggest";
import { text } from "@/lib/page-data";

export const head = defineHead(() => ({ title: "Search" }));

export const loader = defineHandler(async (c) => {
  const query = text(c, "q", MAX_SUGGEST_QUERY);
  // Each league is asked separately, so one league's matches never crowd out the other's.
  let suggestions: Suggestion[] = [];
  let failed = false;
  if (query)
    try {
      const results = await Promise.all(
        LEAGUES.map((league) =>
          getSuggestions({ q: query, league: league.id, limit: DEFAULT_SUGGEST_LIMIT }),
        ),
      );
      suggestions = results.flatMap((result) => result.suggestions.filter(isSuggestion));
    } catch {
      failed = true;
    }
  if (failed) c.status(503);
  return { query, suggestions, failed };
});
export type Props = InferProps<typeof loader>;

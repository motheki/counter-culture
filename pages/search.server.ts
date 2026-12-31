import { defineHandler, defineHead, type InferProps } from "void";
import { type Suggestion } from "@/components/search/suggest";
import { getSuggestions } from "@/lib/search-server";
import { LEAGUES } from "@/components/search/leagues";
import { text } from "@/lib/page-data";

export const head = defineHead(() => ({ title: "Search" }));

export const loader = defineHandler(async (c) => {
  const query = text(c, "q");
  // Each league is asked separately, so one league's matches never crowd out the other's.
  let suggestions: Suggestion[] = [];
  let failed = false;
  if (query)
    try {
      const results = await Promise.all(
        LEAGUES.map((league) => getSuggestions({ q: query, league: league.id, limit: 8 })),
      );
      suggestions = results.flatMap((result) => result.suggestions);
    } catch {
      failed = true;
    }
  if (failed) c.status(503);
  return { query, suggestions, failed };
});
export type Props = InferProps<typeof loader>;

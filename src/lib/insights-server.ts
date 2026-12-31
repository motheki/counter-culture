/** Server adapter for game insights (win probability, betting lines). */
import { ConvexHttpClient } from "convex/browser";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import { insightTtl } from "../../convex/insights/model";
import { CURRENT_CACHE, HISTORICAL_CACHE } from "./football/cache-policy";
import { cachedBySettled } from "./football/data-cache";

export type GameInsights = NonNullable<FunctionReturnType<typeof api.insights.fetch.game>>;
export type InsightData = NonNullable<GameInsights["data"]>;
export type WinProbabilityPoint = InsightData["winProbability"][number];
export type BettingLine = InsightData["lines"][number];
export type InsightLeague = "nfl" | "cfb";

let convex: { url: string; client: ConvexHttpClient } | undefined;

/** What Convex has stored, or undefined when the stored read itself failed. */
async function stored(client: ConvexHttpClient, league: InsightLeague, id: string) {
  try {
    return await client.query(api.insights.read.game, { league, id });
  } catch {
    return undefined;
  }
}

/** A finished game's record is settled; anything else is read again in minutes. */
type Read = { insights: GameInsights | null; settled: boolean };
const insights = cachedBySettled(
  "insights",
  (league: InsightLeague, id: string) => ["insights", `insights:${league}:${id}`],
  { settled: HISTORICAL_CACHE, open: CURRENT_CACHE },
  (read) => read.settled,
  async (league: InsightLeague, id: string): Promise<Read> => {
    const url = process.env.NEXT_PUBLIC_CONVEX_URL;
    if (!url) throw new Error("NOT_CONFIGURED");
    if (!convex || convex.url !== url) convex = { url, client: new ConvexHttpClient(url) };
    const client = convex.client;
    // Stored results come from a query in milliseconds. The fetch action reads
    // ESPN on a runtime that takes seconds to start when idle, so it is only
    // awaited for a game that has never been read.
    const known = await stored(client, league, id);
    if (known === null) return { insights: null, settled: false };
    const doc = known?.stored;
    if (known && doc) {
      const fresh =
        doc.final === known.final &&
        Date.now() - doc.fetchedAt < insightTtl(doc.final, doc.data !== null);
      // Show what is stored now; a background read replaces what is not fresh.
      // The client is shared by every request and sends its mutations one at a
      // time, each from whichever request began the line. A Worker ends a
      // request that is left waiting on another's work, so this one is sent on
      // its own.
      if (!fresh)
        await client
          .mutation(api.insights.read.refresh, { league, id }, { skipQueue: true })
          .catch(() => undefined);
      return {
        insights: { final: known.final, data: doc.data },
        settled: fresh && doc.final && doc.data !== null,
      };
    }
    const result = await client.action(api.insights.fetch.game, { league, id });
    return { insights: result, settled: Boolean(result?.final && result.data) };
  },
);

/** Null when unavailable for any reason: insights never break a game page. */
export async function getGameInsights(league: InsightLeague, id: string) {
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(id)) return null;
  try {
    return (await insights(league, id)).insights;
  } catch {
    console.error("[convex] Game insights unavailable");
    return null;
  }
}

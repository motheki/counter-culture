import { waitUntil } from "void/handler";
/** Server adapter for game insights (win probability, betting lines). */
import { ConvexHttpClient } from "convex/browser";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import { insightTtl } from "../../convex/insights/model";
import { CURRENT_CACHE, HISTORICAL_CACHE } from "./football/cache-policy";
import { cachedBySettled } from "./football/data-cache";

export type GameInsights = NonNullable<FunctionReturnType<typeof api.insights.fetch.game>>;
export type PageInsights = GameInsights & { checkUrl?: string };
export type InsightData = NonNullable<GameInsights["data"]>;
export type WinProbabilityPoint = InsightData["winProbability"][number];
export type BettingLine = InsightData["lines"][number];
export type InsightLeague = "nfl" | "cfb";

let convex: { url: string; client: ConvexHttpClient } | undefined;

function clientForInsights() {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url) throw new Error("NOT_CONFIGURED");
  if (!convex || convex.url !== url) convex = { url, client: new ConvexHttpClient(url) };
  return convex.client;
}

/** Follow a queued refresh directly in storage. A check never goes through
 * the page cache, queues another refresh, or starts an acquisition action. */
export async function readStoredInsights(league: InsightLeague, id: string) {
  const known = await clientForInsights().query(api.insights.read.game, { league, id });
  if (!known) return null;
  const doc = known.stored;
  if (!doc) return { final: known.final, stored: null };
  const fresh =
    doc.final === known.final &&
    Date.now() - doc.fetchedAt < insightTtl(doc.final, doc.data !== null);
  return { final: known.final, stored: { data: doc.data, fresh } };
}

const hasChart = (game: GameInsights | null) => (game?.data?.winProbability.length ?? 0) > 1;
type Read = { insights: GameInsights | null; refreshing?: boolean };
const insights = cachedBySettled(
  "insights",
  (league: InsightLeague, id: string, _completed: boolean) => [
    "insights",
    `insights:${league}:${id}`,
  ],
  // Wait for the storage check at expiry. Only that read knows whether the
  // page should keep checking for a newly queued series.
  {
    settled: { revalidate: HISTORICAL_CACHE.revalidate },
    open: { revalidate: CURRENT_CACHE.revalidate },
  },
  // Betting lines alone must not settle a finished game's chart for a day.
  (read) => !read.refreshing && !!read.insights?.final && hasChart(read.insights),
  // A newly final game must miss any cached pregame lines.
  async (league: InsightLeague, id: string, _completed: boolean): Promise<Read> => {
    // Stored results come from a query in milliseconds. The fetch action reads
    // ESPN on a runtime that takes seconds to start when idle, so it is only
    // awaited for a game that has never been read.
    const known = await readStoredInsights(league, id).catch(() => undefined);
    if (known === null) return { insights: null };
    const doc = known?.stored;
    if (known && doc) {
      // Show what is stored now; a background read replaces what is not fresh.
      // The client is shared by every request and sends its mutations one at a
      // time, each from whichever request began the line. A Worker ends a
      // request that is left waiting on another's work, so this one is sent on
      // its own.
      if (!doc.fresh)
        waitUntil(
          clientForInsights()
            .mutation(api.insights.read.refresh, { league, id }, { skipQueue: true })
            .catch(() => undefined),
        );
      return {
        insights: { final: known.final, data: doc.data },
        refreshing: !doc.fresh,
      };
    }
    return { insights: await clientForInsights().action(api.insights.fetch.game, { league, id }) };
  },
);

/** Only offer follow-up reads after kickoff, while a refresh is pending or
 * in the past week, when another visit may have filled a cached miss. */
export async function getGameInsights(
  league: InsightLeague,
  id: string,
  game: { date: string | null; completed?: boolean },
): Promise<PageInsights | null> {
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(id)) return null;
  const read = await insights(league, id, !!game.completed).catch(() => {
    console.error("[convex] Game insights unavailable");
    return null;
  });
  const result = read?.insights ?? null;
  // A live chart can still be missing the final plays. Keep it on screen
  // while the refresh replaces it with the completed series.
  if (!read?.refreshing && hasChart(result)) return result;
  const age = game.date ? Date.now() - Date.parse(game.date) : NaN;
  const recent = age >= 0 && age < 7 * 86_400_000;
  if (!recent && !(read?.refreshing && (result?.final || age >= 0))) return result;
  return {
    final: result?.final ?? !!game.completed,
    data: result?.data ?? null,
    checkUrl: `/api/insights/${id}?league=${league}`,
  };
}

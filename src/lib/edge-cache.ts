import { currentFootballSeason, gameSeason, HISTORICAL_CACHE } from "./football/cache-policy";

/**
 * Which responses Cloudflare may keep and answer with before the Worker runs
 * (`cache` in void.config.ts). A kept response costs the Worker nothing,
 * where rendering a page costs many times what the plan allows a request.
 *
 * Every page is the same for whoever asks, and its address, query string
 * included, says all that it shows, so a page rendered for one visitor can
 * answer the next. A refusal, an error or a response that sets a cookie is
 * about the request that got it and is never kept. /api responses say for
 * themselves how long they last.
 */

/** Five minutes, as long as current-season data is kept (see cache-policy.ts),
 * then ten more during which one visitor is answered with the old page while
 * Cloudflare fetches a new one. */
export const KEPT = "public, max-age=300, stale-while-revalidate=600";
/** A finished season's page changes no faster than its data, which is kept a day
 * (HISTORICAL_CACHE), and may be answered stale for the rest of that data's week.
 * Each data center keeps its own copy and a deploy starts with none, so a short
 * life rebuilds pages that few people visit far more often than they change. */
export const KEPT_SETTLED = `public, max-age=${HISTORICAL_CACHE.revalidate}, stale-while-revalidate=${HISTORICAL_CACHE.expire - HISTORICAL_CACHE.revalidate}`;
/** What the browser is told for a kept page: ask each time. */
export const ASK_EACH_TIME = "public, max-age=0, must-revalidate";
/** Cloudflare reads this header in place of `Cache-Control` and does not pass it on. */
export const EDGE_HEADER = "Cloudflare-CDN-Cache-Control";

/** A page, a page that does not exist, or a redirect: the same for every request to its address. */
const SAME_FOR_ALL = new Set([200, 301, 302, 307, 308, 404]);

export function keptAtEdge(request: Request, response: Response): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  const { pathname } = new URL(request.url);
  if (pathname.startsWith("/api/") || pathname.startsWith("/assets/")) return false;
  // After middleware, Void turns a manual redirect into a no-store 200.
  if (response.headers.has("location") && request.headers.get("X-VoidPages-Redirect") === "manual")
    return false;
  // Void marks stale-build reloads, streamed data and error boundaries no-store.
  // A CDN override would let those responses displace normal page data.
  if (/(?:^|,)\s*(?:private|no-store)\b/i.test(response.headers.get("cache-control") ?? ""))
    return false;
  return SAME_FOR_ALL.has(response.status) && !response.headers.has("set-cookie");
}

/** Keep sources and finished seasons for a day. Refresh other pages after five minutes. */
export function edgeLifetime(request: Request, now = new Date()): string {
  const { pathname, searchParams } = new URL(request.url);
  // Game links carry no season query. Only NFL game IDs encode a season.
  const game = /^\/nfl\/games\/([^/]+)$/.exec(pathname);
  if (game) {
    const season = gameSeason(game[1]!, now);
    return season !== undefined && season < currentFootballSeason(now) ? KEPT_SETTLED : KEPT;
  }
  if (pathname === "/sources") return KEPT_SETTLED;
  const seasons = searchParams.getAll("season");
  if (seasons.length !== 1 || !/^\d{4}$/.test(seasons[0]!)) return KEPT;
  return Number(seasons[0]) < currentFootballSeason(now) ? KEPT_SETTLED : KEPT;
}

/** `response`, marked for Cloudflare to keep when it may be. */
export function withEdgeCache(request: Request, response: Response, now = new Date()): Response {
  if (!keptAtEdge(request, response)) return response;
  const kept = new Response(response.body, response);
  kept.headers.set(EDGE_HEADER, edgeLifetime(request, now));
  kept.headers.set("Cache-Control", ASK_EACH_TIME);
  return kept;
}

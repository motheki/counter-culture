import { currentCfbSeason } from "./cfb/season";
import { currentFootballSeason, CURRENT_CACHE, HISTORICAL_CACHE } from "./football/cache-policy";

/** Workers Cache can answer before the Worker runs. Let the browser check
 * each time and keep document, navigation and redirect variants separate. */
export const ASK_EACH_TIME = "public, max-age=0, must-revalidate";
export const EDGE_HEADER = "Cloudflare-CDN-Cache-Control";

function directives(seconds: number, stale: number) {
  // Without an explicit limit Workers Cache can serve stale data indefinitely on failure.
  return `public, max-age=${seconds}, stale-while-revalidate=${stale}, stale-if-error=0`;
}
export const KEPT = directives(
  CURRENT_CACHE.revalidate,
  CURRENT_CACHE.expire - CURRENT_CACHE.revalidate,
);
export const KEPT_SETTLED = directives(
  HISTORICAL_CACHE.revalidate,
  HISTORICAL_CACHE.expire - HISTORICAL_CACHE.revalidate,
);

const SAME_FOR_ALL = new Set([200, 301, 302, 307, 308]);

type Deadlines = { refreshAt: number; expires: number };

function responsePolicy(request: Request, response: Response) {
  const { pathname } = new URL(request.url);
  // Omitting a cache header alone permits heuristic caching (including 404s).
  if (
    response.status >= 400 ||
    response.headers.has("set-cookie") ||
    request.headers.has("authorization") ||
    request.headers.has("cookie") ||
    request.headers.has("cf-access-jwt-assertion") ||
    // A missing chart can become available on the next read. This includes
    // prefetches, where Void can inline the result instead of streaming it.
    /^\/(nfl|college)\/games\/[^/]+\/?$/.test(pathname)
  )
    return "no-store";
  if (request.method !== "GET" && request.method !== "HEAD") return "passthrough";
  if (pathname.startsWith("/api/") || pathname.startsWith("/assets/")) return "passthrough";
  if (response.headers.has("location") && request.headers.get("X-VoidPages-Redirect") === "manual")
    return "passthrough";
  // Respect Void's stale-build reloads, streams and error boundaries.
  if (
    /(?:^|,)\s*(?:private|no-store|no-cache)\b/i.test(response.headers.get("cache-control") ?? "")
  )
    return "passthrough";
  return SAME_FOR_ALL.has(response.status) ? "edge" : "passthrough";
}

export function keptAtEdge(request: Request, response: Response): boolean {
  return responsePolicy(request, response) === "edge";
}

/** Only a route that actually reads a season can opt into the long lifetime. */
export function edgeLifetime(request: Request, now = new Date(), data?: Deadlines): string {
  const { pathname, searchParams } = new URL(request.url);
  const seasons = searchParams.getAll("season");
  const league = /^\/(nfl|college)(?:\/(?:teams|players|leaders|games)(?:\/[^/]+)?)?\/?$/.exec(
    pathname,
  )?.[1];
  const current = league === "college" ? currentCfbSeason(now) : currentFootballSeason(now);
  const historical =
    pathname === "/sources" ||
    (league && seasons.length === 1 && /^\d{4}$/.test(seasons[0]) && Number(seasons[0]) < current);
  const life = historical ? HISTORICAL_CACHE : CURRENT_CACHE;
  if (!data) return historical ? KEPT_SETTLED : KEPT;
  const fresh = Math.min(life.revalidate, Math.floor((data.refreshAt - now.getTime()) / 1000));
  if (fresh <= 0) return "no-store";
  const stale = Math.min(
    life.expire - life.revalidate,
    Math.floor((data.expires - now.getTime()) / 1000) - fresh,
  );
  return directives(fresh, stale);
}

export function withEdgeCache(
  request: Request,
  response: Response,
  now = new Date(),
  data?: Deadlines,
): Response {
  const policy = responsePolicy(request, response);
  if (policy === "passthrough") return response;
  if (policy === "no-store") return noStore(response);
  const lifetime = edgeLifetime(request, now, data);
  if (lifetime === "no-store") return noStore(response);
  const kept = new Response(response.body, response);
  kept.headers.set(EDGE_HEADER, lifetime);
  kept.headers.set("Cache-Control", ASK_EACH_TIME);
  if (response.headers.has("location")) kept.headers.append("Vary", "X-VoidPages-Redirect");
  if (request.headers.has("X-VoidPages")) kept.headers.append("Vary", "X-VoidPages-Build");
  return kept;
}

function noStore(response: Response) {
  if (response.headers.get("Cache-Control") === "no-store" && !response.headers.has(EDGE_HEADER))
    return response;
  const live = new Response(response.body, response);
  live.headers.delete(EDGE_HEADER);
  live.headers.set("Cache-Control", "no-store");
  return live;
}

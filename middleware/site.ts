import { pageLifetime, pageRead } from "@/lib/football/memory-cache";
import { publicCache, publicStore } from "@/lib/football/public-cache";
import { defineMiddleware } from "void";
import { declaredBot, footballCrawler, refuseBot } from "@/lib/declared-bot";
import { withEdgeCache } from "@/lib/edge-cache";
import { movedPage } from "@/lib/redirects";

// Limit middleware to the site's routes so fonts, scripts, icons and robots.txt
// are served directly from Cloudflare static assets.
export const paths = [
  "/",
  "/nfl/**",
  "/college/**",
  "/api/**",
  "/players/**",
  "/teams/**",
  "/games/**",
  "/search",
  "/sources",
  "/methodology",
];

export default defineMiddleware(async (c, next) => {
  const request = c.req.raw;
  if (declaredBot(request.headers.get("user-agent")) || footballCrawler(request))
    return refuseBot();
  const redirect = movedPage(new URL(request.url));
  if (redirect) return withEdgeCache(request, redirect);
  if (c.env.KV) publicCache.set(publicStore(c.env.KV));
  pageRead.set(c.isPageRequest());
  await next();
  c.res = withEdgeCache(request, c.res, new Date(), pageLifetime.get());
});

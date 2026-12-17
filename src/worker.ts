import site from "vinext/server/fetch-handler";
import { footballCrawler, refuseBot } from "./lib/declared-bot";
import { withEdgeCache } from "./lib/edge-cache";

/** The site, with each response marked for Cloudflare to keep or not. */
export default {
  async fetch(request, env, ctx) {
    if (footballCrawler(request)) return refuseBot();
    return withEdgeCache(request, await site.fetch(request, env, ctx));
  },
} satisfies ExportedHandler<Env>;

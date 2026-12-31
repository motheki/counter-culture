import { defineHandler } from "void";
import { isCfbId } from "@/components/cfb-ui";
import { isFootballId } from "@/lib/football/ids";
import { readStoredInsights } from "@/lib/insights-server";
import { NflError, nflErrorResponse } from "@/lib/nflread";

/** Only the page loader can start a refresh. Check its result without
 * caching an old chart or a miss in the browser, Worker or CDN. */
export const GET = defineHandler(async (c) => {
  try {
    const params = new URL(c.req.raw.url).searchParams;
    const league = params.get("league");
    const id = c.req.param("id")!;
    if (
      params.size !== 1 ||
      (league !== "nfl" && league !== "cfb") ||
      !(league === "nfl" ? isFootballId(id) : isCfbId(id))
    )
      throw new NflError("INVALID_REQUEST", 400);
    const game = await readStoredInsights(league, id);
    if (!game) throw new NflError("GAME_NOT_FOUND", 404);
    const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
    if (!game.stored?.fresh) return new Response(null, { status: 202, headers });
    const points = game.stored.data?.winProbability;
    if (points && points.length > 1) return Response.json(points, { headers });
    // A completed refresh with no chart ends the wait, even for lines-only games.
    return new Response(null, { status: 204, headers });
  } catch (error) {
    return nflErrorResponse(error);
  }
});

export { OPTIONS, POST, PUT, PATCH, DELETE } from "@/lib/api-methods";

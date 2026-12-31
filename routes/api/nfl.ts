import { defineHandler } from "void";
import { getNflDataset } from "@/lib/nfl-server";
import { footballCacheControl } from "@/lib/football/cache-policy";
import { nflErrorResponse, parseNflSeason, publicSources } from "@/lib/nflread";

export const GET = defineHandler(async (c) => {
  const request = c.req.raw;
  try {
    const season = parseNflSeason(new URL(request.url).searchParams);
    const dataset = await getNflDataset(season);
    return Response.json(publicSources(dataset), {
      headers: {
        "Cache-Control": dataset ? footballCacheControl(season) : "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return nflErrorResponse(error);
  }
});

export { OPTIONS, POST, PUT, PATCH, DELETE } from "@/lib/api-methods";

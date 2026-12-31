import { defineHandler } from "void";
import { getPlayerProfile } from "@/lib/nfl-server";
import { footballCacheControl } from "@/lib/football/cache-policy";
import { nflErrorResponse, parseNflSeason, publicSources } from "@/lib/nflread";
export const GET = defineHandler(async (c) => {
  const request = c.req.raw;
  try {
    const id = c.req.param("id")!;
    const season = parseNflSeason(new URL(request.url).searchParams);
    const profile = await getPlayerProfile(id, season);
    return Response.json(publicSources(profile), {
      status: profile ? 200 : 404,
      headers: {
        "Cache-Control": profile
          ? footballCacheControl(season === undefined ? undefined : profile.player.season)
          : "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return nflErrorResponse(error);
  }
});

export { OPTIONS, POST, PUT, PATCH, DELETE } from "@/lib/api-methods";

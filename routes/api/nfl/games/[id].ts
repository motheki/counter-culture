import { defineHandler } from "void";
import { getGameProfile } from "@/lib/nfl-server";
import { footballCacheControl } from "@/lib/football/cache-policy";
import { NflError, nflErrorResponse, publicSources } from "@/lib/nflread";
export const GET = defineHandler(async (c) => {
  const request = c.req.raw;
  try {
    if (new URL(request.url).searchParams.size) throw new NflError("INVALID_REQUEST", 400);
    const id = c.req.param("id")!;
    const profile = await getGameProfile(id);
    return Response.json(publicSources(profile), {
      status: profile ? 200 : 404,
      headers: {
        "Cache-Control": profile ? footballCacheControl(profile.game.season) : "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return nflErrorResponse(error);
  }
});

export { OPTIONS, POST, PUT, PATCH, DELETE } from "@/lib/api-methods";

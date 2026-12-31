import { defineHandler } from "void";
import { searchPlayers } from "@/lib/nfl-server";
import { footballCacheControl } from "@/lib/football/cache-policy";
import { NflError, nflErrorResponse, validateNflSeason } from "@/lib/nflread";
export const GET = defineHandler(async (c) => {
  const request = c.req.raw;
  try {
    const p = new URL(request.url).searchParams;
    if (
      [...p.keys()].some(
        (k) =>
          !["query", "season", "team", "position", "limit", "offset"].includes(k) ||
          p.getAll(k).length !== 1,
      )
    )
      throw new NflError("INVALID_SEARCH", 400);
    const number = (key: string) => {
      const value = p.get(key);
      if (value === null) return undefined;
      if (!/^\d{1,4}$/.test(value)) throw new NflError("INVALID_SEARCH", 400);
      return Number(value);
    };
    const season = number("season");
    if (season !== undefined) validateNflSeason(season);
    const result = await searchPlayers({
      query: p.get("query") ?? "",
      season,
      team: p.get("team") ?? undefined,
      position: p.get("position") ?? undefined,
      limit: number("limit"),
      offset: number("offset"),
    });
    return Response.json(result, {
      headers: {
        "Cache-Control": result.total ? footballCacheControl(season) : "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return nflErrorResponse(error);
  }
});

export { OPTIONS, POST, PUT, PATCH, DELETE } from "@/lib/api-methods";

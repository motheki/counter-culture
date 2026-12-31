import { defineHandler } from "void";
import { getGamePlays } from "@/lib/nfl-server";
import { parseGamePlays } from "@/lib/football/plays";
import { nflErrorResponse } from "@/lib/nflread";

export const GET = defineHandler(async (c) => {
  const request = c.req.raw;
  try {
    const id = c.req.param("id")!;
    const input = parseGamePlays(id, new URL(request.url).searchParams);
    return Response.json(await getGamePlays(input), {
      headers: {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return nflErrorResponse(error);
  }
});

export { OPTIONS, POST, PUT, PATCH, DELETE } from "@/lib/api-methods";

import { defineHandler } from "void";
import { createHash, timingSafeEqual } from "node:crypto";
import { invalidateTag } from "@/lib/football/memory-cache";
import { invalidatePublic } from "@/lib/football/public-cache";
import { revalidationTags } from "@/lib/football/cache-policy";
import { NflError, nflErrorResponse } from "@/lib/nflread";
/** Operator-only cache invalidation after a separately confirmed CLI import. No DB writes. */
export const POST = defineHandler(async (c) => {
  const request = c.req.raw;
  const secret = c.env.CRON_SECRET,
    authorization = request.headers.get("authorization");
  if (
    !secret ||
    !authorization ||
    authorization.length > 4096 ||
    !timingSafeEqual(
      createHash("sha256").update(authorization).digest(),
      createHash("sha256").update(`Bearer ${secret}`).digest(),
    )
  )
    return Response.json(
      { code: "UNAUTHORIZED" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  try {
    // Scope is explicit in the URL; reject bodies rather than silently ignoring a scope.
    // Read it: a Worker hands a POST without a body an empty stream, not null.
    if ((await request.text()) !== "") throw new NflError("INVALID_REVALIDATION", 400);
    const tags = revalidationTags(new URL(request.url).searchParams);
    for (const tag of tags) invalidateTag(tag);
    if (c.env.KV) await invalidatePublic(c.env.KV, tags);
    return Response.json({ revalidated: true, tags }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return nflErrorResponse(error);
  }
});

export {
  postOnly as GET,
  postOnly as PUT,
  postOnly as PATCH,
  postOnly as DELETE,
  postOnly as OPTIONS,
} from "@/lib/api-methods";

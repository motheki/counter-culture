import { defineHandler } from "void";
import { createHash, timingSafeEqual } from "node:crypto";

export const GET = defineHandler(async (c) => {
  const request = c.req.raw;
  const secret = c.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  // Fail closed BEFORE invoking the importer (including DDL/source probes).
  // Hashing gives timingSafeEqual equal-sized inputs even for malformed tokens.
  const valid =
    !!secret &&
    !!authorization &&
    authorization.length <= 4096 &&
    timingSafeEqual(
      createHash("sha256").update(authorization).digest(),
      createHash("sha256").update(`Bearer ${secret}`).digest(),
    );
  if (!valid)
    return Response.json(
      { code: "UNAUTHORIZED" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  // NFLverse bulk updates run in GitHub Actions, outside serverless time limits.
  // Never allow the legacy ESPN writer to overwrite the NFLverse publication.
  return Response.json(
    {
      code: "REFRESH_MOVED",
      message: "NFLverse refresh is managed by the data-refresh workflow.",
    },
    { status: 410, headers: { "Cache-Control": "no-store" } },
  );
});

export { OPTIONS, POST, PUT, PATCH, DELETE } from "@/lib/api-methods";

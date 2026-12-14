"use node";
/** College football ingestion: acquire through sportsdataverse, model with pure
 * functions, then publish a new generation (see ./publish and ./store).
 *
 * The scheduled check first asks whether upstream changed at all. A refresh
 * records what it was built from (`sourceOf`); the next check compares those
 * validators with a few header requests and one poll read, and downloads the
 * season only when one of them differs. A refresh that found a recent game
 * without a box score file records nothing, so the next check downloads and
 * asks the game's summary again (see ./acquire).
 *
 * The schedule file gains a day's results the next morning. Through the night
 * a second, lighter check (`scores`) asks ESPN's scoreboard instead, and
 * refreshes the season when it holds a final the last refresh did not see (see
 * ./scoreboard). */
import { createHash } from "node:crypto";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { internalAction, type ActionCtx } from "../_generated/server";
import { currentCfbSeason, isCfbSeason } from "../../src/lib/cfb/season";
import { assetsUnchanged, sourceRecord, withSdv, type SourceRecord } from "../sdv/client";
import { acquireFinals, acquirePoll, acquireSeason } from "./acquire";
import { MODEL_VERSION, modelSeason, type CfbPoll } from "./model";
import { publishModel, refreshResult } from "./publish";
import { finalsKey, OVERLAY_DAYS, PROBE_DAYS, scoreDays, type FinalScore } from "./scoreboard";

/** The release files one season is read from (see ./acquire). */
export const SEASON_ASSETS = 6;
/** The poll is the only input without a validator; the check reads it again. */
const POLL_HOST = "cdn.espn.com";
const PROBE_MS = 60_000;

const pollDigest = (poll: CfbPoll | null) =>
  createHash("sha256").update(JSON.stringify(poll)).digest("hex");

/** What the scoreboard said of each day, for a scores check to compare. */
export const scoreDigests = (finals: ReadonlyMap<string, readonly FinalScore[]>) =>
  [...finals].map(([day, games]) => ({
    day,
    digest: createHash("sha256").update(finalsKey(games)).digest("hex"),
  }));

/** Whether the scoreboard holds a result the last refresh did not see. A day
 * without finals has nothing to publish, whatever was recorded for it. */
export function freshFinals(
  finals: ReadonlyMap<string, readonly FinalScore[]>,
  seen: readonly { day: string; digest: string }[],
): boolean {
  const known = new Map(seen.map((entry) => [entry.day, entry.digest]));
  return scoreDigests(finals).some(
    ({ day, digest }) => finals.get(day)!.length > 0 && known.get(day) !== digest,
  );
}

/** What a later check can compare, or null when this acquisition cannot be
 * compared: a file without a strong validator, a file count other than the
 * season's, a request to a source the check does not read again, or a recent
 * game still waiting for its box score file (`pendingBoxes`). The validators
 * cannot vouch for that game: its summary may be corrected, or may hold
 * tomorrow what it lacked today, so the next check downloads. */
export function sourceOf(record: SourceRecord, poll: CfbPoll | null, pendingBoxes = 0) {
  const assets = [...record.assets].map(([url, etag]) => ({ url, etag }));
  if (
    pendingBoxes > 0 ||
    assets.length !== SEASON_ASSETS ||
    [...record.otherHosts].some((host) => host !== POLL_HOST) ||
    !assets.every((asset): asset is { url: string; etag: string } => asset.etag !== null)
  )
    return null;
  return {
    model: MODEL_VERSION,
    assets: assets.sort((a, b) => a.url.localeCompare(b.url)),
    poll: pollDigest(poll),
  };
}

/** The active generation when nothing it was built from has changed; null to
 * download. A check that cannot complete is not evidence either way: download. */
async function unchangedGeneration(
  ctx: Pick<ActionCtx, "runQuery">,
  season: number,
  now: Date,
): Promise<Id<"cfbGenerations"> | null> {
  const known = await ctx.runQuery(internal.cfb.store.source, { season });
  if (!known || known.model !== MODEL_VERSION) return null;
  const signal = AbortSignal.timeout(PROBE_MS);
  try {
    if (!(await assetsUnchanged(known.assets, fetch, signal))) return null;
    const poll = await withSdv(fetch, signal, () => acquirePoll(season, now));
    return pollDigest(poll) === known.poll ? known.generation : null;
  } catch {
    return null;
  }
}

async function refresh(
  ctx: Pick<ActionCtx, "runMutation">,
  season: number,
  dryRun: boolean,
  now = new Date(),
) {
  if (!isCfbSeason(season, now)) throw new Error("CFB_INVALID_SEASON");
  // One library transport for every league: host allow-list, size cap, no credentials.
  // The season in progress takes the results the scoreboard holds ahead of the
  // schedule file. They are read outside the source record: the scores check
  // (`scores`) is what reads them again, not the file validators.
  const finals =
    season === currentCfbSeason(now)
      ? await withSdv(fetch, undefined, () => acquireFinals(scoreDays(now, OVERLAY_DAYS)))
      : null;
  const record = sourceRecord();
  const input = await withSdv(
    fetch,
    undefined,
    () => acquireSeason(season, now, finals ? [...finals.values()].flat() : []),
    record,
  );
  if (input.scoreboardFinals)
    console.log(
      `[cfb] ${season}: ${input.scoreboardFinals} results from the scoreboard ahead of the schedule file`,
    );
  if (input.live.pending)
    console.log(
      `[cfb] ${season}: ${input.live.filled} of ${input.live.pending} recent games without a box score file got one from their game summary`,
    );
  const result = await publishModel(ctx, modelSeason(input), dryRun);
  if (result.generation)
    await ctx.runMutation(internal.cfb.store.recordSource, {
      season,
      generation: result.generation as Id<"cfbGenerations">,
      source: sourceOf(record, input.poll, input.live.pending),
      scores: finals ? scoreDigests(finals) : undefined,
    });
  return result;
}

/** Refresh one season. `dryRun` downloads and models but writes nothing. */
export const refreshSeason = internalAction({
  args: { season: v.number(), dryRun: v.optional(v.boolean()) },
  returns: refreshResult,
  handler: (ctx, { season, dryRun }) => refresh(ctx, season, dryRun ?? false),
});

const unchanged = v.object({
  season: v.number(),
  outcome: v.literal("unchanged"),
  generation: v.id("cfbGenerations"),
});

/** Scheduled (see ../cadence): keep the season in progress current. Inert until
 * an operator has imported at least one season; downloads nothing while
 * upstream is unchanged, and writes nothing while the modeled season is. */
export const daily = internalAction({
  args: {},
  returns: v.union(refreshResult, unchanged, v.null()),
  handler: async (ctx) => {
    if (!(await ctx.runQuery(internal.cfb.store.tracked, {}))) return null;
    const now = new Date();
    const season = currentCfbSeason(now);
    const generation = await unchangedGeneration(ctx, season, now);
    if (
      generation &&
      (await ctx.runMutation(internal.cfb.store.confirm, {
        season,
        generation,
      }))
    )
      return { season, outcome: "unchanged" as const, generation };
    return refresh(ctx, season, false, now);
  },
});

/** Scheduled through the night (see ../cadence): publish the results of games
 * that have just ended. One scoreboard read per day and division decides: with
 * no result the last refresh did not see, nothing is downloaded or written. */
export const scores = internalAction({
  args: {},
  returns: v.union(
    refreshResult,
    v.object({ season: v.number(), outcome: v.literal("unchanged") }),
    v.null(),
  ),
  handler: async (ctx) => {
    if (!(await ctx.runQuery(internal.cfb.store.tracked, {}))) return null;
    const now = new Date();
    const season = currentCfbSeason(now);
    const seen = await ctx.runQuery(internal.cfb.store.scores, { season });
    const finals = await withSdv(fetch, AbortSignal.timeout(PROBE_MS), () =>
      acquireFinals(scoreDays(now, PROBE_DAYS)),
    );
    if (!freshFinals(finals, seen)) return { season, outcome: "unchanged" as const };
    return refresh(ctx, season, false, now);
  },
});

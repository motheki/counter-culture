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
 * a second check (`scores`) asks ESPN's scoreboard instead (see ./scoreboard).
 * It downloads nothing else and publishes no generation: a final the stored
 * season does not hold is written into it, a few documents per game (see
 * ./results). The season is replaced once, by the next daily check. */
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

/** Results written per transaction: each reads and rewrites one game and its
 * two teams, far inside the limits of a mutation. */
export const FINALS_BATCH = 40;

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

/** The finals of every day whose scoreboard differs from what was recorded:
 * the results that may be new, each game once. Empty when the scoreboard holds
 * nothing the season was not already given; a day without finals has nothing
 * to publish, whatever was recorded for it. */
export function freshFinals(
  finals: ReadonlyMap<string, readonly FinalScore[]>,
  seen: readonly { day: string; digest: string }[],
): FinalScore[] {
  const known = new Map(seen.map((entry) => [entry.day, entry.digest]));
  const fresh = new Map<string, FinalScore>();
  for (const { day, digest } of scoreDigests(finals))
    if (known.get(day) !== digest)
      for (const final of finals.get(day)!) fresh.set(final.gameId, final);
  return [...fresh.values()];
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
 * that have just ended. One scoreboard read per day and division is all it
 * downloads. With no result the season was not already given, nothing is
 * written; otherwise the games that ended are completed in place, and the
 * season itself is left for the daily check to replace. */
export const scores = internalAction({
  args: {},
  returns: v.union(
    v.object({ season: v.number(), outcome: v.literal("unchanged") }),
    v.object({ season: v.number(), outcome: v.literal("results"), games: v.number() }),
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
    const fresh = freshFinals(finals, seen);
    if (!fresh.length) return { season, outcome: "unchanged" as const };
    let games = 0;
    for (let from = 0; from < fresh.length; from += FINALS_BATCH) {
      const last = from + FINALS_BATCH >= fresh.length;
      games += await ctx.runMutation(internal.cfb.store.applyFinals, {
        season,
        finals: fresh.slice(from, from + FINALS_BATCH),
        // Recorded with the last batch: a check that stops early asks again.
        scores: last ? scoreDigests(finals) : undefined,
      });
    }
    if (games) console.log(`[cfb] ${season}: ${games} results from the scoreboard`);
    return { season, outcome: "results" as const, games };
  },
});

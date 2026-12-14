import { v, type Infer } from "convex/values";
import * as c from "../compact";

// Acquisition/model semantics changed (a roster record without a provider id is
// identified by name and birth date across seasons, not once per season); older
// source checkpoints must rebuild.
export const SOURCE_VERSION = 5;
// Retained at 2 for stored legacy bootstrap-certificate schema compatibility.
export const REFRESH_WRITER_PROTOCOL = 2;
export const SOURCE_BASE = "https://github.com/nflverse/nflverse-data/releases/download/";
/** Most bytes of one source file a refresh holds at once or reads by range. */
export const SOURCE_FILE_BYTES = 80 * 1024 ** 2;
/** Largest release file a revision may name. A file is read by column range,
 * so its size bounds nothing a refresh holds, and it says little about the
 * data: metadata a writer attached has made a 4 MB file 69 MB overnight. */
export const SOURCE_ASSET_BYTES = 1024 ** 3;
// Fixed, conservative accounting for bounded checkpoint/ledger/control writes.
export const CHECKPOINT_STORAGE_BYTES = 64_000;
export const CHECKPOINT_WRITE_BYTES = 256_000;
// Generation and season control documents are rewritten by each storage batch.
export const CHECKPOINT_BATCH_BYTES = 2 * CHECKPOINT_STORAGE_BYTES;
export const assetRevision = v.object({
  url: v.string(),
  resource: v.string(),
  etag: v.string(),
  size: v.number(),
});
// Signed query parameters are ephemeral and must never enter stored metadata.
export function sourceResource(url: string): string {
  const parsed = new URL(url);
  return `${parsed.origin}${parsed.pathname}`;
}
export const sourceRevision = v.object({
  version: v.number(),
  projectionVersion: v.number(),
  season: v.number(),
  retention: c.retention,
  assets: v.array(assetRevision),
  // Digest of the ESPN observations a season's projection depends on. Absent
  // for seasons built from release assets alone.
  espn: v.optional(v.string()),
});
export type SourceRevision = Infer<typeof sourceRevision>;
export type AssetRevision = Infer<typeof assetRevision>;
export const sourceCheckpoint = v.object({
  generation: v.id("footballGenerations"),
  fingerprint: v.string(),
  source: sourceRevision,
});
export const fence = v.object({
  active: v.union(v.id("footballGenerations"), v.null()),
  revision: v.number(),
});
export type Fence = Infer<typeof fence>;
export const checkpointState = v.object({
  ...fence.fields,
  fingerprint: v.union(v.string(), v.null()),
  pending: v.union(v.id("footballGenerations"), v.null()),
  checkpoint: v.union(sourceCheckpoint, v.null()),
  estimate: v.union(c.estimate, v.null()),
});
export type CheckpointState = Infer<typeof checkpointState>;

export function strongEtag(value: string | null): value is string {
  return value !== null && value.length <= 256 && /^"[\x21\x23-\x7e]+"$/.test(value);
}
export function sourceUrls(season: number, includePlays: boolean): string[] {
  return [
    "teams/teams_colors_logos",
    "players/players",
    `rosters/roster_${season}`,
    "schedules/games",
    ...(season >= 1999
      ? [
          `stats_player/stats_player_week_${season}`,
          `stats_team/stats_team_week_${season}`,
          ...(includePlays ? [`pbp/play_by_play_${season}`] : []),
        ]
      : []),
  ].map((path) => `${SOURCE_BASE}${path}.parquet`);
}
export function validateSourceRevision(source: SourceRevision) {
  const urls = sourceUrls(source.season, c.retainPlays(source.season, source.retention));
  if (
    !Number.isInteger(source.season) ||
    source.season < 1920 ||
    source.season > 2200 ||
    source.version !== SOURCE_VERSION ||
    source.projectionVersion !== c.PROJECTION_VERSION ||
    (source.espn !== undefined && !/^[a-z0-9:-]{1,96}$/.test(source.espn)) ||
    source.assets.length !== urls.length ||
    source.assets.some(
      (a, i) =>
        a.url !== urls[i] ||
        !strongEtag(a.etag) ||
        !(
          a.resource === a.url ||
          /^https:\/\/release-assets\.githubusercontent\.com\/[^?#\s]{1,512}$/.test(a.resource)
        ) ||
        !Number.isSafeInteger(a.size) ||
        a.size < 12 ||
        a.size > SOURCE_ASSET_BYTES,
    )
  )
    throw new Error("INVALID_SOURCE_REVISION");
}
export function sameSource(a: SourceRevision | null, b: SourceRevision): boolean {
  return (
    a !== null &&
    a.version === b.version &&
    a.projectionVersion === b.projectionVersion &&
    a.season === b.season &&
    a.retention.currentSeason === b.retention.currentSeason &&
    a.retention.completedSeasons === b.retention.completedSeasons &&
    a.espn === b.espn &&
    a.assets.length === b.assets.length &&
    a.assets.every(
      (asset, i) =>
        asset.url === b.assets[i].url &&
        asset.resource === b.assets[i].resource &&
        asset.etag === b.assets[i].etag &&
        asset.size === b.assets[i].size,
    )
  );
}
export function usableCheckpoint(state: CheckpointState): SourceRevision | null {
  const cp = state.checkpoint;
  return cp && cp.generation === state.active && cp.fingerprint === state.fingerprint
    ? cp.source
    : null;
}
export function assertFence(actual: Fence, expected: Fence) {
  if (actual.active !== expected.active || actual.revision !== expected.revision)
    throw new Error("STALE_CHECKPOINT");
}
export function assertTarget(deployment: string, cloudUrl: string | undefined) {
  if (!/^[a-z]+-[a-z]+-\d+$/.test(deployment) || cloudUrl !== `https://${deployment}.convex.cloud`)
    throw new Error("REFRESH_TARGET_MISMATCH");
}

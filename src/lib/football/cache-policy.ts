import { validateNflSeason, NflError } from "../nflread";

export const FOOTBALL_TAG = "football";
export const CATALOG_TAG = "football:catalog";
export const LATEST_TAG = "football:latest";
export const CROSS_SEASON_TAG = "football:cross-season";
export const CURRENT_CACHE = { stale: 60, revalidate: 300, expire: 900 };
export const HISTORICAL_CACHE = {
  stale: 300,
  revalidate: 86400,
  expire: 604800,
};

/** The prior NFL season remains current through February (including the playoffs). */
export function currentFootballSeason(now = new Date()) {
  return now.getUTCFullYear() - (now.getUTCMonth() < 2 ? 1 : 0);
}
/** A game id leads with its season (2026_14_ATL_CLE). Any other id is read as
 * the latest season's, which is refreshed soonest. */
export function gameSeason(id: string, now = new Date()) {
  const season = Number(/^(\d{4})_/.exec(id)?.[1]);
  return season >= 1920 && season <= now.getUTCFullYear() ? season : undefined;
}
export function seasonTag(season: number) {
  return `football:season:${validateNflSeason(season)}`;
}
export function footballCachePolicy(season?: number, now = new Date()) {
  if (season !== undefined) validateNflSeason(season);
  return season !== undefined && season < currentFootballSeason(now)
    ? HISTORICAL_CACHE
    : CURRENT_CACHE;
}
export function footballCacheTags(season?: number) {
  return [FOOTBALL_TAG, season === undefined ? LATEST_TAG : seasonTag(season)];
}
/** Lifetime and tags of a stored read of one season, or of the latest. */
export function footballCacheEntry(season?: number) {
  return { life: footballCachePolicy(season), tags: footballCacheTags(season) };
}
export function footballCacheControl(season?: number) {
  const policy = footballCachePolicy(season);
  return `public, max-age=${policy.stale}, s-maxage=${policy.revalidate}, stale-while-revalidate=${policy.expire - policy.revalidate}`;
}
/** No arbitrary tags or implicit global flush. Global invalidation is an explicit emergency. */
export function revalidationTags(params: URLSearchParams) {
  if (
    [...params.keys()].some(
      (key) => !["season", "all"].includes(key) || params.getAll(key).length !== 1,
    )
  )
    throw new NflError("INVALID_REVALIDATION", 400);
  if (params.has("all")) {
    if (params.get("all") !== "true" || params.has("season"))
      throw new NflError("INVALID_REVALIDATION", 400);
    return [FOOTBALL_TAG];
  }
  const value = params.get("season");
  if (value !== null && !/^\d{4}$/.test(value)) throw new NflError("INVALID_SEASON", 400);
  const season = value === null ? currentFootballSeason() : validateNflSeason(Number(value));
  return [seasonTag(season), LATEST_TAG, CATALOG_TAG, CROSS_SEASON_TAG];
}

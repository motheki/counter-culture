/** College football season arithmetic shared by Convex and the Void server. */

/** ESPN player and team box scores start in 2004. */
export const MIN_CFB_SEASON = 2004;

/** A season is named for the year it kicks off; bowls run into January and the
 * next season's data appears in August. */
export function currentCfbSeason(now = new Date()): number {
  return now.getUTCFullYear() - (now.getUTCMonth() < 7 ? 1 : 0);
}

export function isCfbSeason(season: unknown, now = new Date()): season is number {
  return (
    typeof season === "number" &&
    Number.isInteger(season) &&
    season >= MIN_CFB_SEASON &&
    season <= now.getUTCFullYear()
  );
}

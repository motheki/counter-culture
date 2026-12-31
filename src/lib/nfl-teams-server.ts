import { getFootballToday } from "./nfl-server";
import { createConvexNflStore } from "./convex-store";
import { validateNflSeason } from "./nflread";
import { footballTeamId } from "./football/ids";
import { currentFootballSeason, footballCacheEntry } from "./football/cache-policy";
import { missingAs, requireFootballResult } from "./football/cache-result";
import { cached } from "./football/data-cache";

const store = createConvexNflStore();
const teams = cached(
  "nfl:teams",
  footballCacheEntry,
  async (season: number) => {
    const result = await store.getTeams(season);
    return requireFootballResult(result.length ? result : null);
  },
  (season) =>
    season < currentFootballSeason()
      ? {
          key: `nfl:teams:${season}`,
          accepts: (value) =>
            Array.isArray(value) &&
            value.length > 0 &&
            value.every((team) => typeof team.id === "string" && typeof team.name === "string"),
        }
      : undefined,
);
export async function getNflTeams(season: number) {
  return missingAs(
    teams(validateNflSeason(season, Number((await getFootballToday()).slice(0, 4)))),
    [],
  );
}
const team = cached(
  "nfl:team-row",
  (_id: string, season: number) => footballCacheEntry(season),
  async (id: string, season: number) => requireFootballResult(await store.getTeam(id, season)),
);
export async function getNflTeam(id: string, season: number) {
  return missingAs(
    team(
      footballTeamId(id),
      validateNflSeason(season, Number((await getFootballToday()).slice(0, 4))),
    ),
    null,
  );
}

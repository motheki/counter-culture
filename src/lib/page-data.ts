import { currentFootballSeason } from "@/lib/football/cache-policy";
import type { CloudContext } from "void";
import { HTTPException } from "hono/http-exception";
import { seasonValue } from "@/components/nfl-ui";
import { cfbSeasonValue } from "@/components/cfb-ui";
import { getFootballToday, getNflDirectory } from "@/lib/nfl-server";

/** Preserve duplicate parameters for validation, especially season and year. */
export function value(c: CloudContext, key: string) {
  const values = c.req.queries(key);
  return values?.length === 1 ? values[0] : values;
}

export function text(c: CloudContext, key: string, max = 64) {
  const raw = value(c, key);
  return typeof raw === "string" ? raw.trim().slice(0, max) : "";
}

export async function readSeason(c: CloudContext, league: "nfl" | "college") {
  const today = await getFootballToday();
  const season = value(c, "season");
  try {
    return league === "nfl"
      ? seasonValue(season, Number(today.slice(0, 4)))
      : cfbSeasonValue(season, new Date(today));
  } catch {
    throw new HTTPException(404);
  }
}

/** Show the league's unavailable state without caching it as a successful page. */
export function unavailable(c: CloudContext) {
  c.status(503);
  c.header("Cache-Control", "no-store");
  return { unavailable: true } as const;
}

export async function directoryData(c: CloudContext) {
  const season = await readSeason(c, "nfl");
  try {
    const [latest, today] = await Promise.all([
      getNflDirectory(season, "games"),
      getFootballToday(),
    ]);
    // A new calendar year's schedule can arrive before the Super Bowl.
    const current = currentFootballSeason(new Date(today));
    const directory =
      season === undefined && latest && latest.season > current && latest.seasons.includes(current)
        ? await getNflDirectory(current, "games")
        : latest;
    if (!directory) return { directory: null, today };
    const { season: selected, seasons, teams, games } = directory;
    return { directory: { season: selected, seasons, teams, games }, today };
  } catch {
    return unavailable(c);
  }
}

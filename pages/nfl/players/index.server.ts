import { defineHandler, defineHead, type InferProps } from "void";
import { getAvailableSeasons, searchPlayers } from "@/lib/nfl-server";
import { getNflTeams } from "@/lib/nfl-teams-server";
import type { NflTeam } from "@/lib/nfl-types";
import { POSITIONS } from "@/components/nfl-ui";
import { unavailable, readSeason, text } from "@/lib/page-data";

export const head = defineHead(() => ({ title: "NFL players" }));

export const loader = defineHandler(async (c) => {
  const requested = await readSeason(c, "nfl");
  const q = text(c, "q", 100);
  const filter = text(c, "position", 8);
  const position = POSITIONS.includes(filter) ? filter : "";
  const id = text(c, "team", 8);
  const team = /^\d{1,4}$/.test(id) ? id : "";
  let seasons: number[];
  let initial;
  let season;
  let teams: NflTeam[] = [];
  const list = (year: number) =>
    Promise.all([
      searchPlayers({
        query: q,
        season: year,
        position: position || undefined,
        team: team || undefined,
        limit: 25,
        offset: 0,
      }),
      getNflTeams(year),
    ]);
  try {
    if (requested !== undefined) {
      season = requested;
      [seasons, [initial, teams]] = await Promise.all([getAvailableSeasons(), list(requested)]);
    } else {
      seasons = await getAvailableSeasons();
      season = seasons[0];
      if (season !== undefined) [initial, teams] = await list(season);
    }
  } catch {
    return unavailable(c);
  }
  return { initial, q, position, team, season, seasons, teams };
});
export type Props = InferProps<typeof loader>;

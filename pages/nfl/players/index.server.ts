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
  try {
    seasons = await getAvailableSeasons();
    season = requested ?? seasons[0];
    if (season !== undefined) {
      [initial, teams] = await Promise.all([
        searchPlayers({
          query: q,
          season,
          position: position || undefined,
          team: team || undefined,
          limit: 25,
          offset: 0,
        }),
        getNflTeams(season),
      ]);
    }
  } catch {
    return unavailable(c);
  }
  return { initial, q, position, team, season, seasons, teams };
});
export type Props = InferProps<typeof loader>;

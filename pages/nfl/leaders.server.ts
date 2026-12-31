import { defineHandler, defineHead, defer, type InferProps } from "void";
import { getAvailableSeasons } from "@/lib/nfl-server";
import { getNflTeams } from "@/lib/nfl-teams-server";
import { getNflLeaderBoards } from "@/components/nfl/leaders-source";
import { unavailable, readSeason } from "@/lib/page-data";

export const head = defineHead(() => ({ title: "NFL leaders" }));

export const loader = defineHandler(async (c) => {
  const requested = await readSeason(c, "nfl");
  let seasons;
  try {
    seasons = await getAvailableSeasons();
  } catch {
    return unavailable(c);
  }
  const season = requested ?? seasons[0];
  if (season === undefined) return { empty: true } as const;
  return {
    season,
    seasons,
    boards: defer(() =>
      Promise.all([getNflLeaderBoards(season), getNflTeams(season).catch(() => [])]),
    ),
  };
});
export type Props = InferProps<typeof loader>;

import { defineHandler, defineHead, type InferProps } from "void";
import { getCfbBracket } from "@/components/college/playoff-source";
import {
  getCfbLeaders,
  getCfbOverview,
  getCfbScoreboard,
  getCfbSeasons,
  getCfbWeeks,
} from "@/lib/cfb-server";
import { unavailable, readSeason } from "@/lib/page-data";

export const head = defineHead(() => ({
  title: "College football",
  meta: [
    {
      name: "description",
      content:
        "College football by season: this week's games, the AP Top 25, national leaders and conference standings.",
    },
  ],
}));

export const loader = defineHandler(async (c) => {
  const season = await readSeason(c, "college");
  let overview;
  let scoreboard;
  let leaders;
  let bracket;
  let seasons: number[] = [];
  // A failed section is "unavailable", never shown as an empty week or season.
  const failed = { scoreboard: false, leaders: false };
  try {
    [overview, scoreboard, leaders, bracket] = await Promise.all([
      getCfbOverview(season),
      getCfbScoreboard({ season, subdivision: "fbs" }).catch(() => {
        failed.scoreboard = true;
        return null;
      }),
      getCfbLeaders(season).catch(() => {
        failed.leaders = true;
        return null;
      }),
      // The bracket is an addition: without it the page still shows its season.
      getCfbWeeks(season)
        .then((schedule) => schedule && getCfbBracket(schedule, "fbs"))
        .catch(() => null),
    ]);
    if (!overview) seasons = await getCfbSeasons();
  } catch {
    return unavailable(c);
  }
  return { season, overview, scoreboard, leaders, bracket, seasons, failed };
});
export type Props = InferProps<typeof loader>;

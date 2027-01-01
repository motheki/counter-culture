import { highlights } from "@/components/college/highlights";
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
    const current = getCfbScoreboard({ season, subdivision: "fbs" }).catch(() => {
      failed.scoreboard = true;
      return null;
    });
    [overview, scoreboard, leaders, bracket] = await Promise.all([
      getCfbOverview(season),
      current,
      getCfbLeaders(season).catch(() => {
        failed.leaders = true;
        return null;
      }),
      getCfbWeeks(season)
        .then((schedule) => schedule && getCfbBracket(schedule, "fbs", current))
        .catch(() => null),
    ]);
    if (!overview) seasons = await getCfbSeasons();
  } catch {
    return unavailable(c);
  }
  return {
    season,
    data: overview && highlights(overview, scoreboard, leaders),
    bracket,
    seasons,
    failed,
  };
});
export type Props = InferProps<typeof loader>;

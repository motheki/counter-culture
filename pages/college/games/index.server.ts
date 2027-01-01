import { defineHandler, defineHead, type InferProps } from "void";
import { getFootballToday } from "@/lib/nfl-server";
import { parseCfbWeek } from "@/components/cfb-ui";
import { getCfbBracket } from "@/components/college/playoff-source";
import { cfbGamesPlan } from "@/components/college/schedule";
import { getCfbScoreboard, getCfbSeasons, getCfbWeeks } from "@/lib/cfb-server";
import type { CfbWeek } from "@/lib/cfb-types";
import { unavailable, readSeason, text } from "@/lib/page-data";

export const head = defineHead(() => ({
  title: "College games",
  meta: [
    {
      name: "description",
      content:
        "Division I college football games by week: the games to come, the scores, and the playoff bracket.",
    },
  ],
}));

export const loader = defineHandler(async (c) => {
  const requested = await readSeason(c, "college");
  const asOfDate = await getFootballToday();
  const division: "fbs" | "fcs" = text(c, "division", 3) === "fcs" ? "fcs" : "fbs";
  let schedule;
  let seasons: number[] = [];
  try {
    schedule = await getCfbWeeks(requested);
    if (!schedule) seasons = await getCfbSeasons();
  } catch {
    return unavailable(c);
  }
  if (!schedule) return { requested, seasons, empty: true as const };
  const { season } = schedule;
  const asked = {
    week: parseCfbWeek(text(c, "week", 8)),
    upcoming: parseCfbWeek(text(c, "upcoming", 8)),
  };
  const plan = cfbGamesPlan(schedule.weeks, asOfDate, asked);
  const board = (week: CfbWeek | null) =>
    week
      ? getCfbScoreboard({
          season,
          seasonType: week.seasonType,
          week: week.week,
          subdivision: division,
        })
      : Promise.resolve(null);
  let results;
  let upcoming;
  let bracket;
  try {
    [results, upcoming, bracket] = await Promise.all([
      board(plan.results),
      board(plan.upcoming),
      getCfbBracket(schedule, division),
    ]);
  } catch {
    return unavailable(c);
  }
  return { schedule, asked, plan, asOfDate, results, upcoming, bracket, division } as const;
});
export type Props = InferProps<typeof loader>;

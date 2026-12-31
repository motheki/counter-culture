import { defineHandler, defineHead, type InferProps } from "void";
import { getCfbSeasons, getCfbTeams } from "@/lib/cfb-server";
import { unavailable, readSeason, text } from "@/lib/page-data";

export const head = defineHead(() => ({
  title: "College teams",
  meta: [
    {
      name: "description",
      content: "Every Division I football team by subdivision and conference, in standings order.",
    },
  ],
}));

export const loader = defineHandler(async (c) => {
  const season = await readSeason(c, "college");
  let directory;
  let seasons: number[] = [];
  try {
    directory = await getCfbTeams(season);
    if (!directory) seasons = await getCfbSeasons();
  } catch {
    return unavailable(c);
  }
  const division = text(c, "division");
  return { season, directory, seasons, division };
});
export type Props = InferProps<typeof loader>;

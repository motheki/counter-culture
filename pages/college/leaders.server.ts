import { defineHandler, defineHead, type InferProps } from "void";
import { getCfbLeaders, getCfbSeasons } from "@/lib/cfb-server";
import { unavailable, readSeason } from "@/lib/page-data";

export const head = defineHead(() => ({
  title: "College leaders",
  meta: [
    { name: "description", content: "National FBS statistical leaders by category and season." },
  ],
}));

export const loader = defineHandler(async (c) => {
  const season = await readSeason(c, "college");
  let leaders;
  let seasons: number[] = [];
  try {
    leaders = await getCfbLeaders(season);
    if (!leaders) seasons = await getCfbSeasons();
  } catch {
    return unavailable(c);
  }
  return { season, leaders, seasons };
});
export type Props = InferProps<typeof loader>;

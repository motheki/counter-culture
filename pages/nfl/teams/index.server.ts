import { defineHandler, defineHead, type InferProps } from "void";
import { directoryData } from "@/lib/page-data";
import { divisionStandings } from "@/components/nfl/standings";

export const head = defineHead(() => ({ title: "NFL teams" }));

export const loader = defineHandler(async (c) => {
  const data = await directoryData(c);
  if ("unavailable" in data) return data;
  if (!data.directory) return { directory: null };
  const { season, seasons, teams, games } = data.directory;
  return { directory: { season, seasons, tables: divisionStandings(teams, games) } };
});
export type Props = InferProps<typeof loader>;

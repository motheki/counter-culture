import { defineHandler, defineHead, type InferProps } from "void";
import { getFootballToday } from "@/lib/nfl-server";
import { isCfbId } from "@/components/cfb-ui";
import { getCfbRecruiting, getCfbTeam } from "@/lib/cfb-server";
import { teamChartColor } from "@/lib/football/team-colors";
import { unavailable, readSeason } from "@/lib/page-data";

export const head = defineHead(() => ({ title: "College team profile" }));

export const loader = defineHandler(async (c) => {
  const season = await readSeason(c, "college");
  const id = c.req.param("id")!;
  if (!isCfbId(id)) return c.notFound();
  // Recruiting is optional. Overlap it with the profile for a known year.
  const signingClass = (year: number) => getCfbRecruiting(year + 1).catch(() => null);
  const requested = season === undefined ? null : signingClass(season);
  let profile;
  try {
    profile = await getCfbTeam(id, season);
  } catch {
    return unavailable(c);
  }
  if (!profile) return c.notFound();
  // The class that signs during this season. Recruiting never breaks the page.
  const recruiting = await (season === profile.season ? requested : signingClass(profile.season));
  const teamId = profile.team.teamId;
  const entry = recruiting?.teams.find((team) => team.teamId === teamId);
  const commits = recruiting?.prospects.filter((prospect) => prospect.commit?.teamId === teamId);
  return {
    profile,
    chart: await teamChartColor("cfb", profile.team.teamId),
    asOfDate: await getFootballToday(),
    recruiting:
      recruiting && commits && (entry || commits.length)
        ? { year: recruiting.year, entry, commits, prospectCount: recruiting.prospects.length }
        : null,
  };
});
export type Props = InferProps<typeof loader>;

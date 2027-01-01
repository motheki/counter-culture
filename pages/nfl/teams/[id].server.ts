import { teamSeason } from "@/components/nfl/team-season";
import { publicSources } from "@/lib/nflread";
import { defineHandler, defineHead, type InferProps } from "void";
import { getTeamProfile, getFootballToday, getNflDirectory } from "@/lib/nfl-server";
import { getNflTeams } from "@/lib/nfl-teams-server";
import { teamChartColor } from "@/lib/football/team-colors";
import { footballTeamId } from "@/lib/football/ids";
import { unavailable, readSeason } from "@/lib/page-data";

export const head = defineHead(() => ({ title: "Team profile" }));

export const loader = defineHandler(async (c) => {
  const season = await readSeason(c, "nfl");
  const id = c.req.param("id")!;
  let canonicalId;
  try {
    canonicalId = footballTeamId(id);
  } catch {
    return c.notFound();
  }
  // The directory already contains the team index. Start it with the profile
  // when the season is known, and respect a profile's season fallback.
  const directory = (year: number) => getNflDirectory(year, "games").catch(() => null);
  let profile;
  const requested = season === undefined ? null : directory(season);
  try {
    profile = await getTeamProfile(canonicalId, season);
  } catch {
    return unavailable(c);
  }
  if (!profile) return c.notFound();
  const league = await (season === profile.season ? requested : directory(profile.season));
  const selected = league?.season === profile.season ? league : null;
  let teams;
  try {
    teams = selected?.teams.length ? selected.teams : await getNflTeams(profile.season);
  } catch {
    return unavailable(c);
  }
  return {
    profile: publicSources(profile),
    chart: await teamChartColor("nfl", profile.team.id),
    teams,
    asOfDate: await getFootballToday(),
    context: teamSeason(profile, teams, selected?.games),
  };
});
export type Props = InferProps<typeof loader>;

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
  let profile;
  let requestedTeams;
  try {
    [profile, requestedTeams] = await Promise.all([
      getTeamProfile(canonicalId, season),
      season === undefined ? Promise.resolve(null) : getNflTeams(season),
    ]);
  } catch {
    return unavailable(c);
  }
  if (!profile) return c.notFound();
  let teams;
  // The division standing is an enhancement: without the league schedule the profile still renders.
  const league = getNflDirectory(profile.season, "games").catch(() => null);
  try {
    teams =
      requestedTeams && season === profile.season
        ? requestedTeams
        : await getNflTeams(profile.season);
  } catch {
    return unavailable(c);
  }
  const directory = await league;
  return {
    profile: publicSources(profile),
    chart: await teamChartColor("nfl", profile.team.id),
    teams,
    asOfDate: await getFootballToday(),
    leagueGames: directory?.season === profile.season ? directory.games : null,
  };
});
export type Props = InferProps<typeof loader>;

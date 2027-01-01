import { playerRanks } from "@/lib/football/spider";
import { publicSources } from "@/lib/nflread";
import { defineHandler, defineHead, type InferProps } from "void";
import {
  getPlayerProfile,
  getFootballToday,
  getPositionPeers,
  leaderPosition,
} from "@/lib/nfl-server";
import { getNflTeams } from "@/lib/nfl-teams-server";
import { teamChartColor } from "@/lib/football/team-colors";
import { validId } from "@/components/nfl-ui";
import { unavailable, readSeason } from "@/lib/page-data";

export const head = defineHead(() => ({ title: "Player profile" }));

export const loader = defineHandler(async (c) => {
  const season = await readSeason(c, "nfl");
  const id = c.req.param("id")!;
  if (!validId(id)) return c.notFound();
  const ranks = (year: number, position: string) =>
    getPositionPeers(year, position).catch(() => null);
  const hint = season === undefined ? undefined : leaderPosition(id, season);
  const early = season !== undefined && hint ? ranks(season, hint) : null;
  let profile;
  let requestedTeams;
  try {
    [profile, requestedTeams] = await Promise.all([
      getPlayerProfile(id, season),
      season === undefined ? Promise.resolve(null) : getNflTeams(season),
    ]);
  } catch {
    return unavailable(c);
  }
  if (!profile) return c.notFound();
  let teams;
  // The percentile profile is an enhancement: its failure never hides the profile.
  const { player } = profile;
  const peersRequest =
    early && season === player.season && hint === player.position
      ? early
      : ranks(player.season, player.position);
  try {
    teams =
      requestedTeams && season === profile.player.season
        ? requestedTeams
        : await getNflTeams(profile.player.season);
  } catch {
    return unavailable(c);
  }
  return {
    profile: publicSources(profile),
    chart: await teamChartColor("nfl", profile.player.team),
    teams,
    asOfDate: await getFootballToday(),
    peers: playerRanks(player.summaryMetrics ?? [], await peersRequest),
  };
});
export type Props = InferProps<typeof loader>;

import { defineHandler, defineHead, defer, type InferProps } from "void";
import { isCfbId } from "@/components/cfb-ui";
import { getCfbPlayer, getCfbPlayerGames } from "@/lib/cfb-server";
import { teamChartColor } from "@/lib/football/team-colors";
import { unavailable, readSeason } from "@/lib/page-data";

export const head = defineHead(() => ({ title: "College player profile" }));

export const loader = defineHandler(async (c) => {
  const season = await readSeason(c, "college");
  const id = c.req.param("id")!;
  if (!isCfbId(id)) return c.notFound();
  let profile;
  try {
    profile = await getCfbPlayer(id, season);
  } catch {
    return unavailable(c);
  }
  if (!profile) return c.notFound();
  const { player } = profile;
  return {
    profile,
    chart: await teamChartColor("cfb", player.teamId),
    log: defer(() =>
      profile.team
        ? getCfbPlayerGames(player.playerId, profile.season).catch(() => null)
        : Promise.resolve(null),
    ),
  };
});
export type Props = InferProps<typeof loader>;

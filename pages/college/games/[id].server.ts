import { defineHandler, defineHead, defer, type InferProps } from "void";
import { isCfbId } from "@/components/cfb-ui";
import { getCfbGame } from "@/lib/cfb-server";
import { matchupChartColors } from "@/lib/football/team-colors";
import { getGameInsights } from "@/lib/insights-server";
import { unavailable } from "@/lib/page-data";

export const head = defineHead(() => ({ title: "College game" }));

export const loader = defineHandler(async (c) => {
  const id = c.req.param("id")!;
  if (!isCfbId(id)) return c.notFound();
  let profile;
  try {
    profile = await getCfbGame(id);
  } catch {
    return unavailable(c);
  }
  if (!profile) return c.notFound();
  // Void varies prefetches on Purpose. Warm the profile, but read insights on the visit.
  const prefetch = c.isPrefetch();
  return {
    profile,
    colors: await matchupChartColors("cfb", profile.game.home.teamId, profile.game.away.teamId),
    insights: defer(async () =>
      prefetch ? null : getGameInsights("cfb", profile.game.gameId, profile.game),
    ),
  };
});
export type Props = InferProps<typeof loader>;

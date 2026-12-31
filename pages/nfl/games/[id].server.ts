import { publicSources } from "@/lib/nflread";
import { defineHandler, defineHead, defer, type InferProps } from "void";
import { getGameProfile } from "@/lib/nfl-server";
import { matchupChartColors } from "@/lib/football/team-colors";
import { validId } from "@/components/nfl-ui";
import { getGameInsights } from "@/lib/insights-server";
import { unavailable } from "@/lib/page-data";

export const head = defineHead(() => ({ title: "Game details" }));

export const loader = defineHandler(async (c) => {
  const id = c.req.param("id")!;
  if (!validId(id)) return c.notFound();
  let profile;
  try {
    profile = await getGameProfile(id);
  } catch {
    return unavailable(c);
  }
  if (!profile) return c.notFound();
  // Void varies prefetches on Purpose. Warm the profile, but read insights on the visit.
  const prefetch = c.isPrefetch();
  return {
    profile: publicSources(profile),
    colors: await matchupChartColors("nfl", profile.game.homeTeam, profile.game.awayTeam),
    insights: defer(async () =>
      prefetch ? null : getGameInsights("nfl", profile.game.id, profile.game),
    ),
  };
});
export type Props = InferProps<typeof loader>;

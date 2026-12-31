import { defer, defineHandler, type InferProps } from "void";
import { getNflSnapshot } from "@/lib/nfl-server";
import { getNflTeams } from "@/lib/nfl-teams-server";
import { getCfbSnapshot } from "@/lib/cfb-server";
import { heroDeck } from "@/components/hero/hero-deck";

export const loader = defineHandler(() => ({
  nfl: defer(async () => {
    const snapshot = await getNflSnapshot().catch(() => null);
    const teams = snapshot ? await getNflTeams(snapshot.season).catch(() => []) : [];
    return { snapshot, teams };
  }),
  college: defer(() => getCfbSnapshot().catch(() => null)),
  cards: defer(heroDeck),
}));
export type Props = InferProps<typeof loader>;

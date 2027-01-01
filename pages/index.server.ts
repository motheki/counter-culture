import { defer, defineHandler, type InferProps } from "void";
import { getNflSnapshot } from "@/lib/nfl-server";
import { getCfbSnapshot } from "@/lib/cfb-server";

export const loader = defineHandler(async (c) => {
  const nfl = getNflSnapshot().catch(() => null);
  const college = getCfbSnapshot().catch(() => null);
  // A complete memory or nearby KV hit can be rendered and cached as HTML.
  // On a cold read send the shell and stream each league independently.
  const deadline = Promise.withResolvers<null>();
  const timer = setTimeout(() => deadline.resolve(null), 15);
  const ready = await Promise.race([Promise.all([nfl, college]), deadline.promise]);
  clearTimeout(timer);
  if (!ready) return { nfl: defer(() => nfl), college: defer(() => college) };
  if (!ready[0] || !ready[1]) c.header("Cache-Control", "no-store");
  return { nfl: ready[0], college: ready[1] };
});
export type Props = InferProps<typeof loader>;

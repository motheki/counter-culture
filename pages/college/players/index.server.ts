import { defineHandler, defineHead, type InferProps } from "void";
import { BROWSE_PAGE_SIZE, MAX_BROWSE_PAGE, parseBrowseFilters } from "@/components/cfb-search";
import { getCfbPlayers, getCfbSeasons, getCfbTeams, searchCfb } from "@/lib/cfb-server";
import type { CfbGroup } from "@/lib/cfb/metrics";
import { unavailable, readSeason, text, value } from "@/lib/page-data";

export const head = defineHead(() => ({
  title: "College players",
  meta: [
    {
      name: "description",
      content: "Search and browse FBS players by position group, team and season.",
    },
  ],
}));
async function browse(input: { season?: number; group?: CfbGroup; teamId?: string }, page: number) {
  let cursor: string | undefined;
  for (let n = 1; ; n++) {
    const result = await getCfbPlayers({
      ...input,
      cursor,
      limit: BROWSE_PAGE_SIZE,
    });
    if (!result) return null;
    if (n === page || !result.cursor)
      return {
        players: result.players,
        page: n,
        hasMore: Boolean(result.cursor) && n < MAX_BROWSE_PAGE,
      };
    cursor = result.cursor;
  }
}

export const loader = defineHandler(async (c) => {
  const requested = await readSeason(c, "college");
  const q = text(c, "q", 64);
  const { group, team, page } = parseBrowseFilters({
    group: value(c, "group"),
    team: value(c, "team"),
    page: value(c, "page"),
  });
  let directory;
  let listing;
  let search;
  let seasons: number[] = [];
  try {
    [directory, listing, search] = await Promise.all([
      getCfbTeams(requested),
      q
        ? null
        : browse(
            {
              season: requested,
              group: group || undefined,
              teamId: team || undefined,
            },
            page,
          ),
      q ? searchCfb(q, requested) : null,
    ]);
    if (!directory) seasons = await getCfbSeasons();
  } catch {
    return unavailable(c);
  }
  return { requested, directory, listing, search, seasons, q, group, team };
});
export type Props = InferProps<typeof loader>;

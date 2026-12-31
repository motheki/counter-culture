import { getNflSnapshot, getPlayerProfile } from "@/lib/nfl-server";
import { getNflTeams } from "@/lib/nfl-teams-server";
import { getCfbLeaders, getCfbPlayer, getCfbSnapshot } from "@/lib/cfb-server";
import { getNflLeaderCategories } from "@/components/nfl/leaders-source";
import { gameHref, playerHref } from "@/components/nfl-ui";
import { cfbGameHref, cfbLogo, cfbPlayerHref, cfbTeamHref, cfbWeekName } from "@/components/cfb-ui";
import { leagueById, type LeagueId } from "@/components/layout/nav-config";
import {
  chartItems,
  gameItems,
  playerItems,
  teamItems,
  type LeaderInput,
  type OrbitItem,
} from "@/components/hero/deck";

/**
 * Each headline statistic's leader gets a portrait when their profile has one.
 * The profile is the one their own page reads, so it is cached once for both.
 * A profile that cannot be read leaves the card with the team's logo, as every
 * other player's card has: a portrait for each would be a read for each.
 */
async function portraits(
  categories: LeaderInput["categories"],
  portrait: (playerId: string) => Promise<string | null | undefined>,
) {
  const leaders = categories.flatMap((category) => category.rows.slice(0, 1));
  return new Map(
    await Promise.all(
      leaders.map(
        async (row) =>
          [row.playerId, (await portrait(row.playerId).catch(() => null)) ?? null] as const,
      ),
    ),
  );
}

/** The leaders page as the panel below links to it. */
const leadersHref = (league: LeagueId) =>
  leagueById(league).sections.find((section) => section.id === "leaders")?.href ??
  leagueById(league).href;

/** The boards the leaders page reads, or the snapshot's few when those cannot be read. */
const boards = async <T>(read: Promise<T[] | null | undefined>, few: T[]) => {
  const all = await read.catch(() => null);
  return all?.length ? all : few;
};

async function nflItems(): Promise<OrbitItem[]> {
  const snapshot = await getNflSnapshot();
  if (!snapshot) return [];
  const { season } = snapshot;
  const [teams, headshots, categories] = await Promise.all([
    getNflTeams(season).catch(() => []),
    portraits(
      snapshot.leaders,
      async (id) => (await getPlayerProfile(id, season))?.player.headshot,
    ),
    boards(getNflLeaderCategories(season), snapshot.leaders),
  ]);
  const logos = new Map(teams.map((team) => [team.id, team.logo ?? null]));
  const leaders: LeaderInput = {
    league: "nfl",
    categories,
    playerHref: (id) => playerHref(id, season),
    leadersHref: leadersHref("nfl"),
    logo: (teamId) => (teamId ? (logos.get(teamId) ?? null) : null),
    headshots,
  };
  const week = snapshot.seasonType === "POST" ? "Playoffs" : `Week ${snapshot.week}`;
  return [
    ...playerItems(leaders),
    ...chartItems(leaders),
    ...gameItems({
      league: "nfl",
      caption: `${week} · Final`,
      games: snapshot.games.map((game) => ({
        id: game.id,
        href: gameHref(game.id),
        away: { name: game.away.name, image: game.away.logo, score: game.awayScore },
        home: { name: game.home.name, image: game.home.logo, score: game.homeScore },
      })),
    }),
  ];
}

async function collegeItems(): Promise<OrbitItem[]> {
  const snapshot = await getCfbSnapshot();
  if (!snapshot) return [];
  const { season } = snapshot;
  const [headshots, categories] = await Promise.all([
    portraits(snapshot.leaders, async (id) => (await getCfbPlayer(id, season))?.player.headshot),
    boards(
      getCfbLeaders(season).then((leaders) =>
        leaders?.season === season ? leaders.categories : null,
      ),
      snapshot.leaders,
    ),
  ]);
  const leaders: LeaderInput = {
    league: "college",
    categories,
    playerHref: (id) => cfbPlayerHref(id, season),
    leadersHref: leadersHref("college"),
    logo: cfbLogo,
    headshots,
  };
  type Side = (typeof snapshot.games)[number]["home"];
  const side = (team: Side) => ({
    name: team.name,
    image: team.logo,
    rank: team.rank,
    score: team.points,
  });
  return [
    ...playerItems(leaders),
    ...chartItems(leaders),
    ...gameItems({
      league: "college",
      caption: `${cfbWeekName(snapshot.seasonType, snapshot.week)} · Final`,
      games: snapshot.games
        .filter((game) => game.completed)
        .map((game) => ({
          id: game.gameId,
          href: cfbGameHref(game.gameId),
          away: side(game.away),
          home: side(game.home),
        })),
    }),
    ...teamItems({
      league: "college",
      stat: "AP Top 25",
      teams: (snapshot.poll?.ranks ?? []).flatMap((team) =>
        team.teamId
          ? [
              {
                id: team.teamId,
                href: cfbTeamHref(team.teamId, season),
                name: team.name,
                image: cfbLogo(team.teamId),
                record: team.record,
                rank: team.rank,
              },
            ]
          : [],
      ),
    }),
  ];
}

/**
 * The cards for the ring: players, leaderboards, results and ranked teams, from
 * the snapshots the panels below read and the boards the leaders pages read.
 * No data, no cards.
 */
export async function heroDeck() {
  const [nfl, college] = await Promise.all([
    nflItems().catch(() => []),
    collegeItems().catch(() => []),
  ]);
  return nfl.length || college.length ? { nfl, college } : null;
}

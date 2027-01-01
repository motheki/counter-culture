import type { NflSnapshot } from "@/lib/nfl-types";
import type { CfbSnapshot } from "@/lib/cfb-types";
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

/** The leaders page as the panel below links to it. */
const leadersHref = (league: LeagueId) =>
  leagueById(league).sections.find((section) => section.id === "leaders")?.href ??
  leagueById(league).href;

function nflItems(snapshot: NflSnapshot): OrbitItem[] {
  const { season } = snapshot;
  const logos = new Map(
    snapshot.games.flatMap(({ away, home }) => [away, home]).map((team) => [team.id, team.logo]),
  );
  const leaders: LeaderInput = {
    league: "nfl",
    categories: snapshot.leaders,
    playerHref: (id) => playerHref(id, season),
    leadersHref: leadersHref("nfl"),
    logo: (teamId) => (teamId ? (logos.get(teamId) ?? null) : null),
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

function collegeItems(snapshot: CfbSnapshot): OrbitItem[] {
  const { season } = snapshot;
  const leaders: LeaderInput = {
    league: "college",
    categories: snapshot.leaders,
    playerHref: (id) => cfbPlayerHref(id, season),
    leadersHref: leadersHref("college"),
    logo: cfbLogo,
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

/** The same published snapshots drive the panels and the rotating cards. */
export function heroDeck(nfl: NflSnapshot | null, college: CfbSnapshot | null) {
  return nfl || college
    ? { nfl: nfl ? nflItems(nfl) : [], college: college ? collegeItems(college) : [] }
    : null;
}

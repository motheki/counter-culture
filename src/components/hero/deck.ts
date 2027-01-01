import type { LeagueId } from "@/components/layout/nav-config";
import type { Chapter } from "@/components/hero/orbit";
import { formatCfbStat, type CfbFormatName } from "@/lib/format";

/** One team's line on a result card. */
export type OrbitSide = {
  name: string;
  image: string | null;
  /** A poll ranking, where the league has one. */
  rank: number | null;
  score: string;
  won: boolean;
};
/**
 * What a card on the ring shows: a player or a team with one figure, a small
 * chart of a leaderboard, or a game's final score.
 */
export type OrbitItem =
  | {
      kind: "player" | "team";
      key: string;
      league: LeagueId;
      href: string;
      name: string;
      image: string | null;
      /** Position and team for a player; a record for a team. */
      detail: string;
      stat: string;
      value: string;
    }
  | {
      kind: "chart";
      key: string;
      league: LeagueId;
      href: string;
      title: string;
      bars: { name: string; value: string; share: number }[];
    }
  | {
      kind: "game";
      key: string;
      league: LeagueId;
      href: string;
      /** The week and how the game stands, e.g. "Week 14 · Final". */
      caption: string;
      sides: [away: OrbitSide, home: OrbitSide];
    };
export type OrbitKind = OrbitItem["kind"];
/** Each league's cards. The ring mixes them itself, differently on every visit. */
export type OrbitLeagues = Record<LeagueId, OrbitItem[]>;

export type LeaderInput = {
  league: LeagueId;
  categories: {
    key: string;
    label: string;
    format: CfbFormatName;
    rows: {
      playerId: string;
      name: string;
      position: string | null;
      team: string | null;
      teamId: string | null;
      value: number;
    }[];
  }[];
  playerHref(playerId: string): string;
  leadersHref: string;
  logo(teamId: string | null): string | null;
};

/** "Amon-Ra St. Brown" is "St. Brown" on a chart's axis; a single name stays whole. */
export function shortName(name: string): string {
  const [, ...rest] = name.trim().split(/\s+/);
  return rest.length ? rest.join(" ") : name.trim();
}

/** How far down a leaderboard a player card may come from. */
const PLAYER_DEPTH = 5;
/** A statistic gives this many player cards at most, and a league this many in all. */
const PLAYERS_PER_STAT = 2;
const PLAYER_CARDS = 24;

/**
 * Player cards from a league's leaderboards: each statistic's best player who
 * has no card yet, then a second round the same way. Nobody appears twice, so
 * a player who leads three boards leaves room for the ones chasing them.
 */
export function playerItems(input: LeaderInput): OrbitItem[] {
  const used = new Set<string>();
  const items: OrbitItem[] = [];
  for (let round = 0; round < PLAYERS_PER_STAT; round += 1)
    for (const category of input.categories) {
      if (items.length >= PLAYER_CARDS) return items;
      const row = category.rows.slice(0, PLAYER_DEPTH).find((each) => !used.has(each.playerId));
      if (!row) continue;
      used.add(row.playerId);
      items.push({
        kind: "player",
        key: `${input.league}:player:${row.playerId}`,
        league: input.league,
        href: input.playerHref(row.playerId),
        name: row.name,
        image: input.logo(row.teamId),
        detail: [row.position, row.team].filter(Boolean).join(" · "),
        stat: category.label,
        value: formatCfbStat(row.value, category.format),
      });
    }
  return items;
}

/** One chart for each statistic that has rows: its top three, as shares of the leader. */
export function chartItems(input: LeaderInput): OrbitItem[] {
  return input.categories
    .filter((category) => category.rows.length > 0)
    .map((category): OrbitItem => {
      const top = Math.max(...category.rows.map((row) => row.value));
      return {
        kind: "chart",
        key: `${input.league}:chart:${category.key}`,
        league: input.league,
        href: input.leadersHref,
        title: category.label,
        bars: category.rows.slice(0, 3).map((row) => ({
          name: shortName(row.name),
          value: formatCfbStat(row.value, category.format),
          share: top > 0 ? Math.max(0, row.value) / top : 0,
        })),
      };
    });
}

export type GameInput = {
  league: LeagueId;
  caption: string;
  games: {
    id: string;
    href: string;
    away: GameSide;
    home: GameSide;
  }[];
};
type GameSide = {
  name: string;
  image: string | null;
  rank?: number | null;
  /** Unknown until the game has been played. */
  score: number | null;
};

/** A result card for each game with a score on both sides. A tie has no winner. */
export function gameItems(input: GameInput): OrbitItem[] {
  return input.games.flatMap((game): OrbitItem[] => {
    const { away, home } = game;
    if (away.score === null || home.score === null) return [];
    const side = (team: GameSide, other: GameSide): OrbitSide => ({
      name: team.name,
      image: team.image,
      rank: team.rank ?? null,
      score: String(team.score),
      won: team.score! > other.score!,
    });
    return [
      {
        kind: "game",
        key: `${input.league}:game:${game.id}`,
        league: input.league,
        href: game.href,
        caption: input.caption,
        sides: [side(away, home), side(home, away)],
      },
    ];
  });
}

export type TeamInput = {
  league: LeagueId;
  /** What the ranking is, e.g. "AP Top 25". */
  stat: string;
  teams: {
    id: string;
    href: string;
    name: string;
    image: string | null;
    record: string | null;
    rank: number;
  }[];
};

/** A card for each ranked team: its record, and where the ranking puts it. */
export function teamItems(input: TeamInput): OrbitItem[] {
  return input.teams.map((team) => ({
    kind: "team",
    key: `${input.league}:team:${team.id}`,
    league: input.league,
    href: team.href,
    name: team.name,
    image: team.image,
    detail: team.record ?? "",
    stat: input.stat,
    value: `No. ${team.rank}`,
  }));
}

/** A chapter's cards: both leagues to open, and a league with nothing to show borrows the mix. */
export function chapterItems(leagues: OrbitLeagues, chapter: Chapter): OrbitItem[] {
  const all = [...leagues.nfl, ...leagues.college];
  return chapter === "all" || !leagues[chapter].length ? all : leagues[chapter];
}

/**
 * The kinds take turns in this order, so neighbouring seats differ. Ranked
 * teams are few, and come up once for every two of the others.
 */
const KIND_TURNS: OrbitKind[] = ["player", "game", "chart", "player", "game", "chart", "team"];

/**
 * The cards still to deal: a pile for each kind, the order the piles take
 * turns in, and whose turn it is. A small pile comes round again sooner than
 * a large one, which keeps the ring a mix of kinds however lopsided the supply.
 */
export type Dealer = { piles: OrbitItem[][]; at: number[]; turns: number[]; turn: number };

/** Fisher–Yates, with `random` in [0, 1) as `Math.random` gives it. */
function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let index = out.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [out[index], out[other]] = [out[other], out[index]];
  }
  return out;
}

/** Shuffles each kind's pile, and starts somewhere in the order of turns picked at random. */
export function dealer(items: OrbitItem[], random: () => number): Dealer {
  const kinds = [...new Set(KIND_TURNS)].filter((kind) => items.some((item) => item.kind === kind));
  const piles = kinds.map((kind) =>
    shuffled(
      items.filter((item) => item.kind === kind),
      random,
    ),
  );
  const turns = KIND_TURNS.flatMap((kind) => (kinds.includes(kind) ? [kinds.indexOf(kind)] : []));
  return {
    piles,
    at: piles.map(() => 0),
    turns,
    turn: turns.length ? Math.floor(random() * turns.length) : 0,
  };
}

/**
 * The next card that is not already on the ring, from the pile whose turn it
 * is or else the next in turn. Null when every card is on the ring.
 */
export function draw(
  from: Dealer,
  onRing: ReadonlySet<string>,
): { item: OrbitItem | null; dealer: Dealer } {
  const count = from.turns.length;
  for (let step = 0; step < count; step += 1) {
    const turn = (from.turn + step) % count;
    const which = from.turns[turn];
    const pile = from.piles[which];
    for (let skip = 0; skip < pile.length; skip += 1) {
      const item = pile[(from.at[which] + skip) % pile.length];
      if (onRing.has(item.key)) continue;
      const at = [...from.at];
      at[which] = (from.at[which] + skip + 1) % pile.length;
      return { item, dealer: { ...from, at, turn: (turn + 1) % count } };
    }
  }
  return { item: null, dealer: from };
}

/** A card for each of `seats`, no card twice; a seat past the end of a short deck stays empty. */
export function deal(from: Dealer, seats: number): { shown: (OrbitItem | null)[]; dealer: Dealer } {
  const shown: (OrbitItem | null)[] = [];
  const onRing = new Set<string>();
  let current = from;
  for (let seat = 0; seat < seats; seat += 1) {
    const { item, dealer: next } = draw(current, onRing);
    if (item) onRing.add(item.key);
    shown.push(item);
    current = next;
  }
  return { shown, dealer: current };
}

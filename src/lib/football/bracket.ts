/**
 * A single-elimination bracket built from published games. No result is
 * projected: a game is linked to the earlier game one of its teams came from.
 * While the bracket is being played, a round nobody has scheduled yet is a
 * count of open slots, holding whoever is already known to be in it: a team
 * with a bye, and the winner of a game whose place in a fixed bracket is known.
 */
export type BracketSide = {
  id: string;
  name: string;
  /** Abbreviation, or the name when there is none. */
  short: string;
  logo: string | null;
  seed: number | null;
  score: number | null;
};
export type BracketGame = {
  id: string;
  /** Index into the rounds the bracket was built with. */
  round: number;
  date: string | null;
  completed: boolean;
  /** Null for a game nobody has published yet. */
  href: string | null;
  /** A short caption beside the date: a conference or a bowl. */
  label: string | null;
  /** Optional kickoff time or result status alongside the date. */
  status?: string;
  /** Describe unfilled sides when the format determines their roles. */
  placeholders?: [string, string];
  /** Keeps a region's games together (a conference) and orders the regions. */
  group: string | null;
  /** Away or lower-seeded team first, as on a score card. Null for a side
   * nobody has earned yet. */
  sides: [BracketSide | null, BracketSide | null];
  /** For a null side of a game still to be set: the two teams playing for it. */
  awaiting?: [[BracketSide, BracketSide] | null, [BracketSide, BracketSide] | null];
};
/** A team that enters after the first round, against an opponent not yet known. */
export type BracketBye = {
  /** Index of the round it enters, into the rounds the bracket is built with. */
  round: number;
  side: BracketSide;
  label: string | null;
  group: string | null;
};
export type BracketRound = { key: string; label: string; short?: string };
export type BracketNode = { game: BracketGame; feeders: BracketNode[] };
export type Bracket = {
  /** The rounds shown, first to last. */
  rounds: BracketRound[];
  /** Games nothing later was played from yet. `trail` is how many shown
   * rounds lie between the game and the last round that has games. */
  roots: { node: BracketNode; trail: number }[];
  /** Later rounds with pairings still being set, while the bracket is being played.
   * `games` is given when a team is already known to be in one: the round's
   * slots top to bottom, null for a slot with nobody in it. */
  open: { round: BracketRound; slots: number; games?: (BracketGame | null)[] }[];
  champion: BracketSide | null;
};

/** The winning side's index; null for a tie, a missing score or an unplayed game. */
export function bracketWinner(game: BracketGame): 0 | 1 | null {
  const [a, b] = game.sides;
  if (!game.completed || !a || !b) return null;
  if (a.score === null || b.score === null || a.score === b.score) return null;
  return a.score > b.score ? 0 : 1;
}

/** Seeds in bracket order, so neighbours meet: 1, 4, 2, 3 for four. */
function seedSlots(size: number): number[] {
  let slots = [1];
  while (slots.length < size) slots = slots.flatMap((seed) => [seed, slots.length * 2 + 1 - seed]);
  return slots;
}

/** A game nobody has published, with whoever is known to be in it. */
const unset = (
  id: string,
  round: number,
  sides: BracketGame["sides"],
  extra: Partial<BracketGame> = {},
): BracketGame => ({
  id,
  round,
  date: null,
  completed: false,
  href: null,
  label: null,
  group: null,
  sides,
  ...extra,
});

/**
 * One open round's slots with its bye teams in them. Each group's byes come
 * first, then its share of the slots nobody is known to be in, so a group
 * stays beside its own earlier games. Null when no bye enters this round or
 * there are more byes than slots.
 */
function heldSlots(
  round: number,
  slots: number,
  byes: BracketBye[],
): (BracketGame | null)[] | null {
  const entering = byes
    .filter((bye) => bye.round === round)
    .sort((a, b) => (a.group ?? "").localeCompare(b.group ?? ""));
  if (!entering.length || entering.length > slots) return null;
  const groups = [...new Set(entering.map((bye) => bye.group))];
  const empty = slots - entering.length;
  const share = Math.floor(empty / groups.length);
  return groups.flatMap((group, index) => [
    ...entering
      .filter((bye) => bye.group === group)
      // The team with the bye is at home: second, as on a score card.
      .map((bye) =>
        unset(`bye-${round}-${bye.side.id}`, round, [null, bye.side], {
          label: bye.label,
          group: bye.group,
        }),
      ),
    ...Array.from<null>({
      length: share + (index === groups.length - 1 ? empty - share * groups.length : 0),
    }).fill(null),
  ]);
}

/**
 * The bracket of a seeded field, every game in its place: seed 1 at the top,
 * each first-round pair the seeds that add up to one more than the bracket's
 * size, a seed without an opponent sitting the round out. Null when the field
 * or the published games do not fit that shape, which leaves the published
 * games to be drawn as they are.
 */
function seededBracket(
  rounds: BracketRound[],
  games: BracketGame[],
  field: BracketSide[],
): Bracket | null {
  const size = 2 ** rounds.length;
  // More than half the bracket, or there is no first round to play.
  if (rounds.length < 2 || field.length > size || field.length <= size / 2) return null;
  if (!field.every((side, index) => side.seed === index + 1)) return null;
  const seedOf = new Map(field.map((side) => [side.id, side.seed!]));
  if (seedOf.size !== field.length) return null;
  const order = seedSlots(size);
  /** The seeds that can reach game `index` of `round`. */
  const reach = (round: number, index: number) =>
    order.slice(index * 2 ** (round + 1), (index + 1) * 2 ** (round + 1));
  const placed = new Map<string, BracketGame>();
  for (const game of games) {
    const seeds = game.sides.map((side) => (side ? seedOf.get(side.id) : undefined));
    if (seeds.some((seed) => seed === undefined)) return null;
    const index = Array.from({ length: size / 2 ** (game.round + 1) }, (_, at) => at).find((at) =>
      seeds.every((seed) => reach(game.round, at).includes(seed!)),
    );
    const key = `${game.round}:${index}`;
    if (index === undefined || placed.has(key)) return null;
    placed.set(key, game);
  }
  const advanced = (side: BracketSide): BracketSide => ({ ...side, score: null });
  type Entrant = { node: BracketNode } | { bye: BracketSide };
  const build = (round: number, index: number): Entrant => {
    const published = placed.get(`${round}:${index}`);
    if (round === 0) {
      const [high, low] = reach(0, index)
        .sort((a, b) => a - b)
        .map((seed) => field[seed - 1] as BracketSide | undefined);
      if (!low) return { bye: high! };
      // The lower seed travels: first, as on a score card.
      return {
        node: { game: published ?? unset(`open-0-${index}`, 0, [low, high!]), feeders: [] },
      };
    }
    const entrants = [build(round - 1, index * 2), build(round - 1, index * 2 + 1)];
    const feeders = entrants.flatMap((entrant) => ("node" in entrant ? [entrant.node] : []));
    if (published) return { node: { game: published, feeders } };
    const sides = entrants.map((entrant) => {
      if ("bye" in entrant) return entrant.bye;
      const winner = bracketWinner(entrant.node.game);
      return winner === null ? null : advanced(entrant.node.game.sides[winner]!);
    }) as BracketGame["sides"];
    const awaiting = entrants.map((entrant, at) => {
      if (sides[at] || "bye" in entrant) return null;
      const [a, b] = entrant.node.game.sides;
      return a && b ? ([a, b].map(advanced) as [BracketSide, BracketSide]) : null;
    }) as NonNullable<BracketGame["awaiting"]>;
    return {
      node: { game: unset(`open-${round}-${index}`, round, sides, { awaiting }), feeders },
    };
  };
  const top = build(rounds.length - 1, 0);
  if (!("node" in top)) return null;
  const winner = bracketWinner(top.node.game);
  return {
    rounds,
    roots: [{ node: top.node, trail: 0 }],
    open: [],
    champion: winner === null ? null : top.node.game.sides[winner],
  };
}

const byDate = (a: BracketGame, b: BracketGame) =>
  Number(a.href === null) - Number(b.href === null) ||
  (a.date ?? "").localeCompare(b.date ?? "") ||
  a.id.localeCompare(b.id);

export function buildBracket(input: {
  rounds: BracketRound[];
  games: BracketGame[];
  /** Games per round. Given only while the bracket is still being played:
   * rounds after the last published one are then shown as open slots. */
  expected?: number[];
  /** The whole field in seed order, for a bracket that is fixed once seeded.
   * Read only with `expected`: every game still to come is then drawn where
   * it will be played, with whoever is already known to be in it. */
  field?: BracketSide[];
  /** Teams sitting out until a round whose pairings are not fixed. Read only
   * with `expected`, for rounds after the last published one. */
  byes?: BracketBye[];
}): Bracket | null {
  const { rounds, expected } = input;
  const games = input.games.filter((game) => game.round >= 0 && game.round < rounds.length);
  const seeded = expected && input.field ? seededBracket(rounds, games, input.field) : null;
  if (seeded) return seeded;
  if (!games.length) return null;
  const first = Math.min(...games.map((game) => game.round));
  const last = Math.max(...games.map((game) => game.round));
  const nodes = new Map<string, BracketNode>(games.map((game) => [game.id, { game, feeders: [] }]));
  const fed = new Set<string>();
  for (let round = last; round > first; round--) {
    const earlier = games.filter((game) => game.round === round - 1).sort(byDate);
    for (const game of games.filter((entry) => entry.round === round).sort(byDate)) {
      const node = nodes.get(game.id)!;
      for (const side of game.sides) {
        const from = earlier.find(
          (entry) => !fed.has(entry.id) && entry.sides.some((other) => other?.id === side?.id),
        );
        if (!from) continue;
        fed.add(from.id);
        node.feeders.push(nodes.get(from.id)!);
      }
      // Regions stay in one order all the way up; otherwise the card's own order.
      if (node.feeders.length === 2) {
        const [a, b] = node.feeders;
        if (a.game.group && b.game.group && a.game.group.localeCompare(b.game.group) > 0)
          node.feeders.reverse();
      }
    }
  }
  const roots = games
    .filter((game) => !fed.has(game.id))
    .sort(
      (a, b) => (a.group ?? "").localeCompare(b.group ?? "") || a.round - b.round || byDate(a, b),
    );
  // Seeded roots of one round are laid out so the next round's pairs are neighbours.
  const seeds = roots.map((game) =>
    Math.min(...game.sides.map((side) => side?.seed ?? Number.POSITIVE_INFINITY)),
  );
  const size = roots.length;
  if (
    size > 1 &&
    (size & (size - 1)) === 0 &&
    roots.every((game) => game.round === last && !game.group) &&
    [...seeds].sort((a, b) => a - b).every((seed, index) => seed === index + 1)
  ) {
    const order = seedSlots(size);
    const position = new Map(roots.map((game, index) => [game.id, order.indexOf(seeds[index])]));
    roots.sort((a, b) => position.get(a.id)! - position.get(b.id)!);
  }
  const final = games.filter((game) => game.round === rounds.length - 1);
  const winner = final.length === 1 ? bracketWinner(final[0]) : null;
  const end = expected ? rounds.length - 1 : last;
  return {
    rounds: rounds.slice(first, end + 1),
    roots: roots.map((game) => ({ node: nodes.get(game.id)!, trail: last - game.round })),
    open: expected
      ? rounds
          .map((round, index) => ({ round, slots: expected[index] ?? 0, index }))
          .filter(({ index, slots }) => index > last && slots > 0)
          .map(({ round, slots, index }) => {
            const held = heldSlots(index, slots, input.byes ?? []);
            return held ? { round, slots, games: held } : { round, slots };
          })
      : [],
    champion: winner === null ? null : final[0].sides[winner],
  };
}

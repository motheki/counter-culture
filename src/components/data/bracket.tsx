import { useId, type CSSProperties } from "react";
import { IntentLink as Link } from "@/components/intent-link";
import { EntityImage } from "@/components/data/entity-image";
import { shortDate } from "@/components/nfl/game-bits";
import {
  bracketWinner,
  type Bracket,
  type BracketGame,
  type BracketNode,
  type BracketRound,
} from "@/lib/football/bracket";
import { formatCount, MISSING } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Card and column gap; the connectors are drawn in the two halves of the gap. */
const SIZES = "[--bracket-card:10rem] [--bracket-gap:1.5rem] sm:[--bracket-card:11.5rem]";
const span = (columns: number) =>
  `calc(${columns} * var(--bracket-card) + ${Math.max(0, columns - 1)} * var(--bracket-gap))`;

/** The two teams one of which takes an open side: "TTU/MIA", or "Texas Tech or Miami". */
const awaited = (game: BracketGame, index: number) => game.awaiting?.[index] ?? null;

function gameLabel(game: BracketGame, round: BracketRound | undefined) {
  const where = [round?.label, game.label].filter(Boolean).join(", ");
  const names = game.sides.map((side, index) => {
    if (side) return side.name;
    const from = awaited(game, index);
    return from
      ? `the winner of ${from[0].name} and ${from[1].name}`
      : (game.placeholders?.[index] ?? "a team to be decided");
  });
  const [a, b] = game.sides;
  const scored = game.completed || a?.score != null || b?.score != null;
  const matchup = scored
    ? `${names[0]} ${a?.score ?? "unavailable"}, ${names[1]} ${b?.score ?? "unavailable"}`
    : `${names[0]} against ${names[1]}`;
  const state = game.completed
    ? "final"
    : scored
      ? "in progress"
      : game.date
        ? `scheduled ${shortDate(game.date, true)}${game.status ? `, ${game.status}` : ""}`
        : game.href
          ? "date unavailable"
          : "not yet scheduled";
  return `${where ? `${where}: ` : ""}${matchup}, ${state}`;
}

const CARD =
  "relative flex w-(--bracket-card) shrink-0 flex-col gap-1 rounded-lg border px-2.5 py-1.5";

/**
 * One game. A published game links to its page; a game still to be set is the
 * same box with a dashed edge, holding whoever is already known to be in it.
 */
function GameCard({ game, round }: { game: BracketGame; round: BracketRound | undefined }) {
  const winner = bracketWinner(game);
  const scored = game.completed || game.sides.some((side) => side?.score != null);
  const known = game.sides.some((side) => side !== null);
  const seedId = useId();
  const seeds = game.sides
    .flatMap((side) => (side?.seed != null ? [`${side.name} seed ${side.seed}`] : []))
    .join(", ");
  const rows = (
    <>
      {seeds && (
        <span id={seedId} className="sr-only">
          {seeds}
        </span>
      )}
      <span className="flex items-baseline justify-between gap-1 text-[0.6875rem] leading-4 text-muted-foreground">
        <span className="truncate">{game.label ?? (known ? "" : "To be decided")}</span>
        {(game.href || game.date) && (
          <span className="shrink-0 tabular-nums">
            {game.date ? shortDate(game.date) : MISSING}
            {game.status && ` ${game.status}`}
          </span>
        )}
      </span>
      {game.sides.map((side, index) => {
        if (!side) {
          const from = awaited(game, index);
          return (
            <span
              key={index}
              className={cn(
                "truncate text-sm text-muted-foreground",
                game.placeholders && "max-sm:text-[0.8125rem]",
              )}
            >
              {from ? `${from[0].short}/${from[1].short}` : (game.placeholders?.[index] ?? MISSING)}
            </span>
          );
        }
        const won = winner === index;
        const lost = winner !== null && !won;
        return (
          <span key={side.id} className="flex items-center gap-1.5 text-sm">
            <EntityImage decorative src={side.logo} name={side.name} size="xs" kind="logo" />
            <span
              className={cn(
                "flex min-w-0 flex-1 items-baseline gap-1",
                won ? "font-semibold" : lost && "text-muted-foreground",
              )}
            >
              {side.seed !== null && (
                <span className="text-[0.8em] font-medium text-muted-foreground tabular-nums">
                  {side.seed}
                </span>
              )}
              <span className="truncate" title={side.name}>
                {side.short}
              </span>
            </span>
            <span
              className={cn(
                "tabular-nums",
                won ? "font-semibold" : lost && "text-muted-foreground",
              )}
            >
              {scored ? formatCount(side.score) : ""}
            </span>
          </span>
        );
      })}
    </>
  );
  if (!game.href)
    return known || game.placeholders ? (
      <div
        role="group"
        aria-label={gameLabel(game, round)}
        aria-describedby={seeds ? seedId : undefined}
        className={cn(CARD, "border-dashed border-input")}
      >
        {rows}
      </div>
    ) : (
      <div className={cn(CARD, "border-dashed border-input")}>{rows}</div>
    );
  return (
    <Link
      href={game.href}
      aria-label={gameLabel(game, round)}
      aria-describedby={seeds ? seedId : undefined}
      className={cn(CARD, "dotted-edge bg-card transition-colors hover:bg-accent/50")}
    >
      {rows}
    </Link>
  );
}

/** A game of a round nobody has scheduled yet: the same box, with no teams. */
const OPEN: BracketGame = {
  id: "open",
  round: -1,
  date: null,
  completed: false,
  href: null,
  label: null,
  group: null,
  sides: [null, null],
};

/** A game with the games its teams came from to its left, joined by lines. */
function Tree({ node, rounds }: { node: BracketNode; rounds: BracketRound[] }) {
  const count = node.feeders.length;
  return (
    <div className="flex items-center">
      {count > 0 && (
        <>
          <div className="flex flex-col">
            {node.feeders.map((feeder, index) => (
              <div
                key={feeder.game.id}
                className={cn(
                  "relative flex justify-end py-1.5 pr-3",
                  // The stub out of this game, then the rail to its sibling.
                  "after:absolute after:top-1/2 after:right-0 after:w-3 after:border-t after:border-input",
                  count > 1 && "before:absolute before:right-0 before:border-r before:border-input",
                  count > 1 &&
                    (index === 0
                      ? "before:top-1/2 before:bottom-0"
                      : "before:top-0 before:bottom-1/2"),
                )}
              >
                <Tree node={feeder} rounds={rounds} />
              </div>
            ))}
          </div>
          <span aria-hidden="true" className="w-3 shrink-0 border-t border-input" />
        </>
      )}
      <GameCard game={node.game} round={rounds[node.game.round]} />
    </div>
  );
}

/**
 * A playoff bracket read left to right, one column a round. Each game sits
 * beside the games its teams won to reach it; a team that had a bye has none.
 * A game still to be set shows the team waiting in it and, where the bracket
 * is fixed, the two teams playing for the other side. It scrolls sideways on a narrow screen rather than shrinking the cards.
 * `rounds` is the list the bracket was built with, which game rounds index.
 */
export function BracketView({
  bracket,
  rounds,
  label,
}: {
  bracket: Bracket;
  rounds: BracketRound[];
  label: string;
}) {
  const known = bracket.rounds.length - bracket.open.length;
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "-mx-1 overflow-x-auto px-1 pb-2",
        SIZES,
        bracket.rounds[0]?.short && "lg:[--bracket-card:clamp(11.5rem,calc(25vw-3rem),16rem)]",
      )}
    >
      <div className="flex w-max flex-col gap-1">
        <div aria-hidden="true" className="flex gap-(--bracket-gap)">
          {bracket.rounds.map((round) => (
            <span
              key={round.key}
              id={`playoffs-${round.key}`}
              className="w-(--bracket-card) shrink-0 text-xs font-semibold text-muted-foreground"
            >
              {round.label}
            </span>
          ))}
        </div>
        <div className="flex items-stretch gap-(--bracket-gap)">
          {known > 0 && (
            <div className="flex flex-col items-end" style={{ minWidth: span(known) }}>
              {bracket.roots.map(({ node, trail }) => (
                <div
                  key={node.game.id}
                  className="py-1.5"
                  style={
                    trail
                      ? ({
                          marginRight: `calc(${trail} * (var(--bracket-card) + var(--bracket-gap)))`,
                        } as CSSProperties)
                      : undefined
                  }
                >
                  <Tree node={node} rounds={rounds} />
                </div>
              ))}
            </div>
          )}
          {bracket.open.map(({ round, slots, games }) => (
            <div key={round.key} className="flex flex-col justify-around gap-3 py-1.5">
              {Array.from({ length: slots }, (_, index) => (
                <GameCard key={index} game={games?.[index] ?? OPEN} round={round} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

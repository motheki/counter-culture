import type { ReactNode } from "react";
import { BracketView } from "@/components/data/bracket";
import { Section } from "@/components/layout/section";
import type { Bracket, BracketRound } from "@/lib/football/bracket";

/**
 * The "Playoffs" block of a games page: the bracket, or one line saying why
 * there is none to show yet.
 */
export function PlayoffSection({
  bracket,
  rounds,
  label,
  empty,
  description,
}: {
  bracket: Bracket | null;
  /** Every round the bracket was built with. */
  rounds: BracketRound[];
  /** Names the bracket for assistive technology: "2025 NFL playoff bracket". */
  label: string;
  empty: ReactNode;
  description?: ReactNode;
}) {
  return (
    <Section
      id="playoffs"
      title="Playoffs"
      actions={
        bracket?.rounds.some((round) => round.short) && (
          <div
            role="group"
            aria-label="Jump to playoff round"
            className="flex items-center gap-1 lg:hidden"
          >
            {bracket.rounds.map((round) => (
              <button
                key={round.key}
                type="button"
                aria-label={round.label}
                title={round.label}
                onClick={() =>
                  document
                    .getElementById(`playoffs-${round.key}`)
                    ?.scrollIntoView({ block: "nearest", inline: "start" })
                }
                className="inline-flex h-9 min-w-9 items-center justify-center rounded-md border border-input px-2 text-xs font-medium hover:bg-accent"
              >
                {round.short}
              </button>
            ))}
          </div>
        )
      }
      description={bracket?.champion ? `Champion: ${bracket.champion.name}` : description}
    >
      {bracket ? (
        <BracketView bracket={bracket} rounds={rounds} label={label} />
      ) : (
        <p className="text-sm text-muted-foreground">{empty}</p>
      )}
    </Section>
  );
}

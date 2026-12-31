"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Link } from "@void/react";
import { EntityImage } from "@/components/data/entity-image";
import { useHeroStage } from "@/components/hero/hero-stage";
import {
  chapterItems,
  deal,
  dealer,
  draw,
  type Dealer,
  type OrbitItem,
  type OrbitLeagues,
} from "@/components/hero/deck";
import { ORBIT_SEATS, type Chapter } from "@/components/hero/orbit";

const LEAGUE_TAG = { nfl: "NFL", college: "College" } as const;
/** How long the cards take to fade before a chapter's set replaces them (see `.hero-orbit`). */
const LEAVE_MS = 170;

type View = {
  /** The card on each seat, and the cards still to deal. */
  shown: (OrbitItem | null)[];
  dealer: Dealer;
  leaving: boolean;
};

/**
 * The cards on the ring. The stage's clock places them; this decides what each
 * shows. Every chapter is dealt from a fresh shuffle, so no two visits open on
 * the same cards; a card rounding the back of the ring comes out as another,
 * and scrolling to a league swaps the whole ring for that league's.
 *
 * Nothing is dealt until the stage asks, which it does once the page is live:
 * a shuffle made while rendering would differ between the server and the
 * browser, and the seats are invisible until the stage places them anyway.
 *
 * The ring is decoration for assistive technology: the panels below list the
 * same leaders and results and link to the same pages, and they hold still.
 *
 * No card prefetches its page. A seat takes a new card every few seconds for as
 * long as the page is open, and a prefetch for each was a request to the server
 * every few seconds from a tab nobody was looking at.
 */
export function OrbitCards({
  leagues,
  random = Math.random,
}: {
  leagues: OrbitLeagues;
  random?: () => number;
}) {
  const stage = useHeroStage();
  const seats = useRef<(HTMLLIElement | null)[]>([]);
  const [view, setView] = useState<View | null>(null);

  const dealt = (chapter: Chapter): View => ({
    ...deal(dealer(chapterItems(leagues, chapter), random), ORBIT_SEATS.length),
    leaving: false,
  });
  const pass = useEffectEvent((seat: number) => {
    setView((current) => {
      if (!current || current.leaving) return current;
      const onRing = new Set(current.shown.flatMap((item) => (item ? [item.key] : [])));
      const next = draw(current.dealer, onRing);
      // With no more cards than seats, every card is already on the ring.
      if (!next.item) return current;
      const shown = [...current.shown];
      shown[seat] = next.item;
      return { ...current, shown, dealer: next.dealer };
    });
  });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const turnTo = useEffectEvent((chapter: Chapter, immediate: boolean) => {
    clearTimeout(timer.current);
    if (immediate) return setView(dealt(chapter));
    setView((current) => current && { ...current, leaving: true });
    timer.current = setTimeout(() => setView(dealt(chapter)), LEAVE_MS);
  });
  useEffect(() => {
    stage?.attach({ seats: () => seats.current, pass, chapter: turnTo });
    return () => {
      clearTimeout(timer.current);
      stage?.attach(null);
    };
  }, [stage]);

  return (
    <ul className="hero-orbit" aria-hidden="true" data-leaving={view?.leaving || undefined}>
      {ORBIT_SEATS.map((_, index) => {
        const item = view?.shown[index];
        return (
          <li
            key={index}
            ref={(element) => {
              seats.current[index] = element;
            }}
            data-hero-seat
            className="hero-seat"
            style={{ "--seat": index } as React.CSSProperties}
          >
            {item && <OrbitCard key={item.key} item={item} />}
          </li>
        );
      })}
    </ul>
  );
}

function OrbitCard({ item }: { item: OrbitItem }) {
  return (
    <Link
      href={item.href}
      prefetch={false}
      tabIndex={-1}
      data-kind={item.kind}
      className="hero-card dotted-card"
    >
      {item.kind === "chart" ? (
        <>
          <CardCaption title={item.title} league={item.league} />
          <span className="flex flex-col gap-1">
            {item.bars.map((bar, index) => (
              <span key={index} className="hero-bar">
                <span className="truncate text-muted-foreground">{bar.name}</span>
                <span className="hero-bar-track">
                  <span
                    className="hero-bar-fill"
                    style={{ width: `${Math.round(bar.share * 100)}%` }}
                  />
                </span>
                <span className="text-right font-medium tabular-nums">{bar.value}</span>
              </span>
            ))}
          </span>
        </>
      ) : item.kind === "game" ? (
        <>
          <CardCaption title={item.caption} league={item.league} />
          <span className="flex flex-col gap-1">
            {item.sides.map((side, index) => (
              <span key={index} className="hero-side" data-won={side.won || undefined}>
                <EntityImage decorative src={side.image} name={side.name} kind="logo" size="xs" />
                <span className="truncate">
                  {side.rank !== null && (
                    <span className="mr-1 text-xs text-muted-foreground tabular-nums">
                      {side.rank}
                    </span>
                  )}
                  {side.name}
                </span>
                <span className="text-right tabular-nums">{side.score}</span>
              </span>
            ))}
          </span>
        </>
      ) : (
        <>
          <span className="flex items-center gap-2.5">
            <EntityImage decorative src={item.image} name={item.name} kind={item.imageKind} />
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-sm font-semibold">{item.name}</span>
              <span className="truncate text-xs text-muted-foreground">
                {[item.detail, LEAGUE_TAG[item.league]].filter(Boolean).join(" · ")}
              </span>
            </span>
          </span>
          <span className="flex items-baseline justify-between gap-3 border-t dotted-edge pt-1.5">
            <span className="min-w-0 text-xs leading-tight text-muted-foreground">{item.stat}</span>
            <span className="text-base leading-none font-semibold tabular-nums">{item.value}</span>
          </span>
        </>
      )}
    </Link>
  );
}

function CardCaption({ title, league }: { title: string; league: OrbitItem["league"] }) {
  return (
    <span className="flex items-baseline justify-between gap-3">
      <span className="truncate text-xs font-semibold">{title}</span>
      <span className="shrink-0 text-xs text-muted-foreground">{LEAGUE_TAG[league]}</span>
    </span>
  );
}

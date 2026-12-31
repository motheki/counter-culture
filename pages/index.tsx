import { Suspense, use } from "react";
import { CollegePanel, NflPanel, PanelSkeleton } from "@/components/home-panels";
import { HeroStage } from "@/components/hero/hero-stage";
import { OrbitCards } from "@/components/hero/orbit-cards";
import type { Props } from "./index.server";

function HeroDeck({ cards }: Pick<Props, "cards">) {
  const leagues = use(cards);
  return leagues ? <OrbitCards leagues={leagues} /> : null;
}

/**
 * The stage and the content share one grid cell. On a wide screen the stage
 * stays pinned while the content scrolls over its left side, and each block
 * marked `data-hero-chapter` changes what the stage shows as it arrives.
 */
export default function HomePage({ nfl, college, cards }: Props) {
  return (
    <div data-testid="home" data-hero-scope className="home-scene">
      <HeroStage>
        <Suspense fallback={null}>
          <HeroDeck cards={cards} />
        </Suspense>
      </HeroStage>
      <div className="home-content">
        <section aria-labelledby="home-title" data-hero-chapter="all" className="home-hero">
          <h1
            id="home-title"
            className="mx-auto max-w-2xl text-center text-2xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl"
          >
            Every player, team and game.
          </h1>
        </section>
        <div className="home-panels">
          <div data-hero-chapter="nfl">
            <Suspense fallback={<PanelSkeleton />}>
              <NflPanel nfl={nfl} />
            </Suspense>
          </div>
          <div data-hero-chapter="college">
            <Suspense fallback={<PanelSkeleton />}>
              <CollegePanel college={college} />
            </Suspense>
          </div>
        </div>
      </div>
    </div>
  );
}

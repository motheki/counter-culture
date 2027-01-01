import { Suspense, use } from "react";
import { CollegePanel, NflPanel, PanelSkeleton } from "@/components/home-panels";
import { HeroStage } from "@/components/hero/hero-stage";
import { OrbitCards } from "@/components/hero/orbit-cards";
import { heroDeck } from "@/components/hero/hero-deck";
import type { Props } from "./index.server";

function useSnapshot<T extends { season: number }>(value: T | null | Promise<T | null>) {
  return value && "then" in value ? use(value) : value;
}

function Nfl({ nfl }: Pick<Props, "nfl">) {
  return <NflPanel snapshot={useSnapshot(nfl)} />;
}

function College({ college }: Pick<Props, "college">) {
  return <CollegePanel snapshot={useSnapshot(college)} />;
}

function HeroDeck({ nfl, college }: Props) {
  const leagues = heroDeck(useSnapshot(nfl), useSnapshot(college));
  return leagues ? <OrbitCards leagues={leagues} /> : null;
}

/**
 * The stage and the content share one grid cell. On a wide screen the stage
 * stays pinned while the content scrolls over its left side, and each block
 * marked `data-hero-chapter` changes what the stage shows as it arrives.
 */
export default function HomePage(props: Props) {
  return (
    <div data-testid="home" data-hero-scope className="home-scene">
      <HeroStage>
        <Suspense fallback={null}>
          <HeroDeck {...props} />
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
              <Nfl nfl={props.nfl} />
            </Suspense>
          </div>
          <div data-hero-chapter="college">
            <Suspense fallback={<PanelSkeleton />}>
              <College college={props.college} />
            </Suspense>
          </div>
        </div>
      </div>
    </div>
  );
}

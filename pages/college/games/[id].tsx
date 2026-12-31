import { Suspense } from "react";
import { CfbGameProfile, sideName } from "@/components/cfb-game-profile";
import { GameInsights, GameInsightsLoading } from "@/components/game-insights";
import { CfbUnavailable } from "@/components/cfb-shared";
import type { Props } from "./[id].server";

export default function CollegeGamePage(props: Props) {
  if ("unavailable" in props) return <CfbUnavailable title="Game" />;
  const { profile } = props;
  return (
    <div data-testid="cfb-game-content">
      <CfbGameProfile
        profile={profile}
        colors={props.colors}
        insights={
          <Suspense key={profile.game.gameId} fallback={<GameInsightsLoading />}>
            <GameInsights
              insights={props.insights}
              home={{
                abbreviation: sideName(profile.game.home),
                score: profile.game.home.points,
              }}
              away={{
                abbreviation: sideName(profile.game.away),
                score: profile.game.away.points,
              }}
            />
          </Suspense>
        }
      />
    </div>
  );
}

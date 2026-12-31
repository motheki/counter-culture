import { Suspense } from "react";
import { NflGameProfile } from "@/components/nfl-game-profile";
import { NflUnavailable } from "@/components/nfl-shared";
import { GameInsights, GameInsightsLoading } from "@/components/game-insights";
import type { Props } from "./[id].server";

export default function GamePage(props: Props) {
  if ("unavailable" in props) return <NflUnavailable title="Game details" />;
  const { profile } = props;
  const { game } = profile;
  const side = (teamId: string, score: number | null) => {
    const team = profile.teams.find((t) => t.id === teamId);
    return { abbreviation: team?.abbreviation ?? team?.name ?? teamId, score };
  };
  return (
    <div data-testid="game-content">
      <NflGameProfile
        profile={profile}
        colors={props.colors}
        insights={
          <Suspense key={game.id} fallback={<GameInsightsLoading />}>
            <GameInsights
              insights={props.insights}
              home={side(game.homeTeam, game.homeScore)}
              away={side(game.awayTeam, game.awayScore)}
            />
          </Suspense>
        }
      />
    </div>
  );
}

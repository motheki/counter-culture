import { Suspense } from "react";
import { CfbPlayerProfile } from "@/components/cfb-player-profile";
import { CfbGameLog, CfbGameLogSkeleton } from "@/components/college/game-log";
import { CfbUnavailable } from "@/components/cfb-shared";
import { use } from "react";
import type { Props } from "./[id].server";

function GameLog({
  log,
  season,
  group,
  name,
}: {
  log: Extract<Props, { profile: unknown }>["log"];
  season: number;
  group: string | null;
  name: string;
}) {
  const result = use(log);
  return result ? (
    <CfbGameLog entries={result.entries} season={season} group={group} name={name} />
  ) : null;
}
export default function CollegePlayerPage(props: Props) {
  if ("unavailable" in props) return <CfbUnavailable title="Player profile" />;
  const { profile } = props;
  const { player } = profile;
  return (
    <div data-testid="cfb-player-content">
      <CfbPlayerProfile
        profile={profile}
        chart={props.chart}
        gameLog={
          profile.team ? (
            <Suspense fallback={<CfbGameLogSkeleton />}>
              <GameLog
                log={props.log}
                season={profile.season}
                group={player.group}
                name={player.name}
              />
            </Suspense>
          ) : undefined
        }
      />
    </div>
  );
}

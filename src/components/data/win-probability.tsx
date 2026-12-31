"use client";

import { lazy } from "react";
import { ChartFrame } from "@/components/data/chart-frame";

import type { WinPoint } from "@/components/data/win-probability-chart";
import { AWAY_COLOR, HOME_COLOR } from "@/components/data/win-probability-format";

const Chart = import.meta.env.SSR
  ? () => null
  : lazy(() => import("@/components/data/win-probability-chart"));

export function WinProbability({
  points,
  home,
  away,
}: {
  points: WinPoint[];
  home: string;
  away: string;
}) {
  return (
    <ChartFrame
      size="lg"
      legend={[
        { label: `${away} ahead`, color: AWAY_COLOR },
        { label: `${home} ahead`, color: HOME_COLOR },
      ]}
    >
      <Chart points={points} home={home} away={away} />
    </ChartFrame>
  );
}

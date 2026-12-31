"use client";

import { lazy } from "react";
import { ChartViewport } from "@/components/chart-viewport";

import type { SpiderAxis } from "@/lib/football/spider";

const SpiderChart = import.meta.env.SSR
  ? () => null
  : lazy(() => import("@/components/stat-spider-chart"));

/** The radar plots ranked axes only; it needs three to draw a shape. Every
 * spoke is a percentile, whatever unit the statistic itself is counted in. */
export function PercentileRadar({ axes, label }: { axes: SpiderAxis[]; label: string }) {
  const points = axes
    .filter((axis) => axis.percentile !== null && Number.isFinite(axis.percentile))
    .map((axis) => ({
      axis: axis.short ?? axis.label,
      label: axis.label,
      display: axis.display,
      unit: axis.unit,
      percentile: Math.max(0, Math.min(100, axis.percentile!)),
    }));
  if (points.length < 3) return null;
  return (
    <figure className="mx-auto flex w-full max-w-80 flex-col gap-2">
      <ChartViewport size="md">
        <SpiderChart points={points} label={label} />
      </ChartViewport>
      <figcaption className="text-center text-xs text-muted-foreground">
        Each spoke is a percentile: 0 at the center, 100 at the edge
      </figcaption>
    </figure>
  );
}

"use client";

import { lazy, useId, useState } from "react";
import { ChartViewport } from "@/components/chart-viewport";
import { FilterSelect, FilterSelectOption } from "@/components/ui/filter-select";

import type { StatKind } from "@/lib/format";
import type { BarPoint } from "@/components/nfl/nfl-bar-chart";

const BarChart = import.meta.env.SSR
  ? () => null
  : lazy(() => import("@/components/nfl/nfl-bar-chart"));

export type ChartSeries = {
  key: string;
  label: string;
  kind: StatKind;
  points: BarPoint[];
};

export function hasValues(points: BarPoint[]) {
  return points.some((point) => point.value !== null && Number.isFinite(point.value));
}

/** The chart view of a table: one statistic at a time, chosen from the table's columns. */
export function MetricChart({ series, label }: { series: ChartSeries[]; label: string }) {
  const id = useId();
  const available = series.filter((item) => hasValues(item.points));
  const [selected, setSelected] = useState(available[0]?.key ?? "");
  const active = available.find((item) => item.key === selected) ?? available[0];
  if (!active)
    return <p className="py-8 text-center text-sm text-muted-foreground">No values to chart</p>;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {available.length > 1 && (
        <div className="flex items-center gap-2">
          <label htmlFor={id} className="sr-only">
            {label} statistic
          </label>
          <FilterSelect
            id={id}
            value={active.key}
            onValueChange={setSelected}
            className="h-9 w-auto min-w-44"
          >
            {available.map((item) => (
              <FilterSelectOption key={item.key} value={item.key}>
                {item.label}
              </FilterSelectOption>
            ))}
          </FilterSelect>
        </div>
      )}
      <ChartViewport size="md">
        <BarChart points={active.points} label={active.label} kind={active.kind} />
      </ChartViewport>
    </div>
  );
}

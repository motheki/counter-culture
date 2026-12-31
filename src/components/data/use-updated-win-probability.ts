import { useEffect, useState } from "react";
import type { WinProbabilityPoint } from "@/lib/insights-server";

// Cover the fetcher's 25-second timeout, with at most one read in flight.
const CHECK_DELAYS = [750, 1500, 3000, 5000, 8000, 12000];

function isPoint(value: unknown): value is WinProbabilityPoint {
  if (!value || typeof value !== "object") return false;
  const point = value as Partial<WinProbabilityPoint>;
  return (
    typeof point.home === "number" &&
    point.home >= 0 &&
    point.home <= 1 &&
    [point.period, point.homeScore, point.awayScore].every(
      (n) => n === null || Number.isFinite(n),
    ) &&
    [point.clock, point.text].every((s) => s === null || typeof s === "string")
  );
}

/** Null means check again. An empty array is a definitive miss. */
async function readPoints(url: string, signal: AbortSignal): Promise<WinProbabilityPoint[] | null> {
  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
  });
  if (response.status === 202 || response.status >= 500) return null;
  if (response.status !== 200) return [];
  const points: unknown = await response.json();
  return Array.isArray(points) && points.length > 1 && points.every(isPoint) ? points : null;
}

/** The panel is keyed by this URL, so changing games also drops any result. */
export function useUpdatedWinProbability(url: string | undefined) {
  const [points, setPoints] = useState<WinProbabilityPoint[] | null>(null);
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    let attempt = 0;
    const check = async () => {
      const next = await readPoints(url, controller.signal).catch(() => null);
      if (controller.signal.aborted) return;
      if (next === null && ++attempt < CHECK_DELAYS.length) {
        timer = setTimeout(check, CHECK_DELAYS[attempt]);
      } else {
        setPoints(next ?? []);
      }
    };
    let timer = setTimeout(check, CHECK_DELAYS[attempt]);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [url]);
  return points;
}

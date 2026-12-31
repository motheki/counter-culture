"use client";

import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

/** One chart height scale: compact comparisons, standard trends, tall radar/leader charts. */
export const CHART_HEIGHTS = { sm: "h-48", md: "h-64", lg: "h-80" } as const;
export type ChartSize = keyof typeof CHART_HEIGHTS;

/** Mount each heavy chart once it approaches the viewport; keep data tables SSR-visible. */
export function ChartViewport({
  children,
  size = "md",
  className,
}: {
  children: ReactNode;
  size?: ChartSize;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (!("IntersectionObserver" in window)) {
      const frame = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "300px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      data-chart-viewport
      data-size={size}
      className={cn("w-full min-w-0", CHART_HEIGHTS[size], className)}
    >
      {visible ? (
        <Suspense fallback={<Skeleton className="size-full" aria-label="Loading chart" />}>
          {children}
        </Suspense>
      ) : (
        <Skeleton className="size-full" aria-label="Chart loads when visible" />
      )}
    </div>
  );
}

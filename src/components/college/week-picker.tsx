"use client";

import { useId, useTransition } from "react";
import { useRouter } from "@void/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FilterSelect, FilterSelectOption } from "@/components/ui/filter-select";
import { Segmented } from "@/components/data/segmented";
import { cfbSectionHref } from "@/components/cfb-ui";

export type WeekOption = { value: string; label: string };
/** The games page's other choices, carried through every navigation. */
export type GamesQuery = { week?: string; upcoming?: string; division?: string };

/**
 * Previous, next and a week menu for one section of the games page. Each
 * choice is a navigation (kept in `?week=` for results and `?upcoming=` for
 * the games to come), so the section renders on the server and Back returns
 * to the previous week.
 */
export function CfbWeekPicker({
  season,
  weeks,
  selected,
  param = "week",
  noun = "results",
  keep = {},
}: {
  season: number;
  weeks: WeekOption[];
  selected: string;
  param?: "week" | "upcoming";
  /** Names the controls: "Upcoming week", "Next upcoming week". */
  noun?: string;
  keep?: GamesQuery;
}) {
  const id = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const index = weeks.findIndex((week) => week.value === selected);
  const go = (week: string) =>
    startTransition(async () => {
      await router.visit(cfbSectionHref("games", season, { ...keep, [param]: week }), {
        preserveScroll: true,
        resolveOn: "data",
      });
    });
  return (
    <div aria-busy={pending} className="flex items-center gap-1">
      <Button
        variant="outline"
        size="icon-sm"
        className="size-9"
        aria-label={`Previous ${noun} week`}
        disabled={index <= 0}
        onClick={() => go(weeks[index - 1].value)}
      >
        <ChevronLeft aria-hidden="true" />
      </Button>
      <label htmlFor={id} className="sr-only">
        {noun[0].toUpperCase()}
        {noun.slice(1)} week
      </label>
      <FilterSelect id={id} value={selected} onValueChange={go} className="min-h-9 w-40 py-1.5">
        {weeks.map((week) => (
          <FilterSelectOption key={week.value} value={week.value}>
            {week.label}
          </FilterSelectOption>
        ))}
      </FilterSelect>
      <Button
        variant="outline"
        size="icon-sm"
        className="size-9"
        aria-label={`Next ${noun} week`}
        disabled={index < 0 || index >= weeks.length - 1}
        onClick={() => go(weeks[index + 1].value)}
      >
        <ChevronRight aria-hidden="true" />
      </Button>
    </div>
  );
}

/** FBS | FCS for the whole games page; the chosen weeks are kept. */
export function CfbDivisionSwitch({
  season,
  division,
  keep = {},
}: {
  season: number;
  division: "fbs" | "fcs";
  keep?: GamesQuery;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div aria-busy={pending}>
      <Segmented
        label="Subdivision"
        value={division}
        onValueChange={(value) =>
          startTransition(async () => {
            await router.visit(
              cfbSectionHref("games", season, {
                ...keep,
                division: value === "fcs" ? "fcs" : undefined,
              }),
              { preserveScroll: true, resolveOn: "data" },
            );
          })
        }
        options={[
          { value: "fbs", label: "FBS", title: "Games with an FBS team" },
          { value: "fcs", label: "FCS", title: "Games with an FCS team" },
        ]}
      />
    </div>
  );
}

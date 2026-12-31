"use client";

import { useId, useTransition } from "react";
import { useRouter } from "@void/react";
import { FilterSelect, FilterSelectOption } from "@/components/ui/filter-select";
import type { CfbGroup } from "@/lib/cfb/metrics";
import { cfbSectionHref } from "@/components/cfb-ui";

export type FilterOption<T extends string = string> = { value: T; label: string };

function Filter<T extends string>({
  label,
  value,
  onChange,
  options,
  disabled,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: FilterOption<T>[];
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <FilterSelect
        id={id}
        value={value}
        onValueChange={(next) => {
          const selected = options.find((option) => option.value === next);
          if (selected) onChange(selected.value);
        }}
        disabled={disabled}
        className="w-full min-w-0 gap-1 px-2.5 whitespace-nowrap sm:px-3 [&>span]:truncate"
      >
        {options.map((option) => (
          <FilterSelectOption key={option.value} value={option.value}>
            {option.label}
          </FilterSelectOption>
        ))}
      </FilterSelect>
    </div>
  );
}

/**
 * Position group, team and season for the college players table. Filters
 * browse every player, so choosing one leaves a name search. Each
 * change is a navigation, so the table is server-rendered, Back undoes a
 * filter and every view has a shareable URL.
 */
export function CfbPlayerFilters({
  season,
  seasons,
  group,
  team,
  groups,
  teams,
}: {
  season: number;
  seasons: number[];
  group: CfbGroup | "";
  team: string;
  groups: FilterOption<CfbGroup>[];
  teams: FilterOption[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const go = (next: { season?: string; group?: CfbGroup | ""; team?: string }) =>
    startTransition(async () => {
      await router.visit(
        cfbSectionHref("players", Number(next.season ?? season), {
          group: next.group ?? group,
          // Teams differ by season; a new season starts with every team.
          team: next.season ? "" : (next.team ?? team),
        }),
        { preserveScroll: true, resolveOn: "data" },
      );
    });
  return (
    <div
      aria-busy={pending}
      className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_5.75rem] gap-2 sm:grid-cols-[11rem_14rem_7.5rem]"
    >
      <Filter
        label="Position group"
        value={group}
        onChange={(value) => go({ group: value })}
        options={[{ value: "", label: "All positions" }, ...groups]}
      />
      <Filter
        label="Team"
        value={team}
        onChange={(value) => go({ team: value })}
        options={[{ value: "", label: "All teams" }, ...teams]}
      />
      <Filter
        label="Season"
        value={String(season)}
        onChange={(value) => go({ season: value })}
        options={seasons.map((year) => ({
          value: String(year),
          label: String(year),
        }))}
      />
    </div>
  );
}

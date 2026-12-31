"use client";
import { useRouter } from "@void/react";
import { useId, useTransition } from "react";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { FilterSelect, FilterSelectOption } from "@/components/ui/filter-select";
export function SeasonPicker({
  pathname,
  seasons,
  selected,
  label = "Season",
  param = "season",
}: {
  pathname: string;
  seasons: number[];
  selected?: number;
  /** For year lists that are not seasons, such as recruiting classes. */
  label?: string;
  param?: string;
}) {
  const router = useRouter();
  const id = useId();
  const [pending, startTransition] = useTransition();
  const values = [...new Set([...(selected ? [selected] : []), ...seasons])].sort((a, b) => b - a);
  if (values.length <= 1) {
    return (
      <p className="flex min-h-11 items-center gap-2 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium">{values[0] ?? "Unavailable"}</span>
      </p>
    );
  }
  return (
    <FieldGroup className="w-48 max-w-full shrink-0">
      <Field orientation="horizontal">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <FilterSelect
          id={id}
          value={selected ?? ""}
          disabled={pending || !values.length}
          onValueChange={(value) =>
            startTransition(async () => {
              await router.visit(`${pathname}?${param}=${value}`, { resolveOn: "data" });
            })
          }
        >
          {!selected && <FilterSelectOption value="">Latest available</FilterSelectOption>}
          {values.map((year) => (
            <FilterSelectOption key={year} value={year}>
              {year}
            </FilterSelectOption>
          ))}
        </FilterSelect>
        {pending && (
          <span role="status" className="text-xs text-muted-foreground">
            Loading…
          </span>
        )}
      </Field>
    </FieldGroup>
  );
}

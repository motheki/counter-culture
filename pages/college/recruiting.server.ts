import { defineHandler, defineHead, type InferProps } from "void";
import { getCfbRecruiting, getCfbSeasons } from "@/lib/cfb-server";
import { unavailable, value } from "@/lib/page-data";

export const head = defineHead(() => ({
  title: "College recruiting",
  meta: [
    {
      name: "description",
      content: "Team recruiting class rankings and the top high school prospects by class.",
    },
  ],
}));

export const loader = defineHandler(async (c) => {
  const raw = value(c, "year");
  let year: number | undefined;
  if (raw !== undefined) {
    if (typeof raw !== "string" || !/^\d{4}$/.test(raw)) return c.notFound();
    year = Number(raw);
  }
  let recruiting;
  let season: number | null = null;
  try {
    [recruiting, season] = await Promise.all([
      getCfbRecruiting(year),
      getCfbSeasons().then((seasons) => seasons[0] ?? null),
    ]);
  } catch {
    return unavailable(c);
  }
  if (!recruiting && year !== undefined) return c.notFound();
  return { recruiting, season };
});
export type Props = InferProps<typeof loader>;

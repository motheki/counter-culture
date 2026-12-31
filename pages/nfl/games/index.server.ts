import { defineHandler, defineHead, type InferProps } from "void";
import { directoryData, value } from "@/lib/page-data";

export const head = defineHead(() => ({ title: "NFL games" }));

export const loader = defineHandler(async (c) => {
  const data = await directoryData(c);
  if ("unavailable" in data) return data;
  const week = (key: string) => {
    const raw = value(c, key);
    return typeof raw === "string" && /^[A-Z]{3,4}-\d{1,2}$/.test(raw) ? raw : undefined;
  };
  return { ...data, week: week("week"), upcoming: week("upcoming") };
});
export type Props = InferProps<typeof loader>;

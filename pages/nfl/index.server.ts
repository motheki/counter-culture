import { defineHandler, defineHead, type InferProps } from "void";
import { getNflHeadlineBoards } from "@/components/nfl/leaders-source";
import { directoryData } from "@/lib/page-data";

export const head = defineHead(() => ({ title: "NFL" }));

export const loader = defineHandler(async (c) => {
  const data = await directoryData(c);
  if ("unavailable" in data) return data;
  const boards = data.directory ? await getNflHeadlineBoards(data.directory.season) : [];
  return { ...data, boards };
});
export type Props = InferProps<typeof loader>;

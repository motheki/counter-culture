import { defineHandler, defineHead, type InferProps } from "void";
import { directoryData } from "@/lib/page-data";

export const head = defineHead(() => ({ title: "NFL teams" }));

export const loader = defineHandler(directoryData);
export type Props = InferProps<typeof loader>;

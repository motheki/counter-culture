import { isFootballId } from "./football/ids";
import { isPublicSourceList, isRecord, type PublicData } from "./nflread";
import type { NflSource } from "./nfl-types";

export interface QuestionPlayerMatch {
  playerId: string;
  name: string;
  position: string;
  team: string | null;
  season: number;
}

type PlayerFields = Omit<QuestionPlayerMatch, "season">;
type QuestionRow = PlayerFields & { season?: number; value: number; rank: number };

export type NflQuestionResult = {
  scope?: string;
  title: string;
  season: number;
  metric: { key: string; label: string };
  explanation: string;
  sources: NflSource[];
} & (
  | { kind: "players"; matches: QuestionPlayerMatch[]; rows: [] }
  | { kind?: "statistics"; matches?: []; rows: QuestionRow[] }
);

export type PublicQuestionResult = PublicData<NflQuestionResult>;

function year(season: unknown) {
  return (
    typeof season === "number" &&
    Number.isInteger(season) &&
    season >= 1920 &&
    season <= new Date().getUTCFullYear()
  );
}

function playerFields(value: unknown): value is Record<string, unknown> & PlayerFields {
  return (
    isRecord(value) &&
    typeof value.playerId === "string" &&
    isFootballId(value.playerId) &&
    typeof value.name === "string" &&
    typeof value.position === "string" &&
    (value.team === null || typeof value.team === "string")
  );
}

function isRow(row: unknown): row is QuestionRow {
  return (
    playerFields(row) &&
    typeof row.value === "number" &&
    Number.isFinite(row.value) &&
    typeof row.rank === "number" &&
    Number.isSafeInteger(row.rank) &&
    row.rank > 0 &&
    (row.season === undefined || year(row.season))
  );
}

/** Bound untrusted JSON before it becomes links or chart data. */
export function isNflQuestionResult(data: unknown): data is PublicQuestionResult {
  return (
    isRecord(data) &&
    typeof data.title === "string" &&
    year(data.season) &&
    isRecord(data.metric) &&
    typeof data.metric.key === "string" &&
    typeof data.metric.label === "string" &&
    typeof data.explanation === "string" &&
    isPublicSourceList(data.sources) &&
    (data.scope === undefined || typeof data.scope === "string") &&
    Array.isArray(data.rows) &&
    data.rows.length <= 50 &&
    data.rows.every(isRow) &&
    (data.kind === "players"
      ? data.rows.length === 0 &&
        Array.isArray(data.matches) &&
        data.matches.length <= 36 &&
        data.matches.every((player) => playerFields(player) && year(player.season))
      : (data.kind === undefined || data.kind === "statistics") &&
        (data.matches === undefined || (Array.isArray(data.matches) && data.matches.length === 0)))
  );
}

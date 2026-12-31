import type { FootballMetric, GamePlaysPage, NflPlayer, PlayerSearchResult } from "./nfl-types";
import { isPlayCursor, PLAY_PAGE_SIZE } from "./football/plays";
import { isFootballId } from "./football/ids";
import { isRecord } from "./nflread";

const nullableNumber = (value: unknown) =>
  value === null || (typeof value === "number" && Number.isFinite(value));
const nullableString = (value: unknown) => value === null || typeof value === "string";

/** Only bounded play DTOs cross the browser boundary; no storage/chunk metadata. */
export function isGamePlaysPage(value: unknown): value is GamePlaysPage {
  return (
    isRecord(value) &&
    typeof value.available === "boolean" &&
    (value.nextCursor === null || isPlayCursor(value.nextCursor)) &&
    Array.isArray(value.plays) &&
    value.plays.length <= PLAY_PAGE_SIZE &&
    value.plays.every(
      (play) =>
        isRecord(play) &&
        typeof play.id === "string" &&
        play.id.length > 0 &&
        play.id.length <= 120 &&
        typeof play.text === "string" &&
        play.text.length <= 10000 &&
        (play.period === null || (Number.isInteger(play.period) && Number(play.period) >= 0)) &&
        nullableString(play.clock) &&
        typeof play.scoringPlay === "boolean",
    ) &&
    new Set(value.plays.map((play) => play.id)).size === value.plays.length &&
    (value.available || (value.plays.length === 0 && value.nextCursor === null)) &&
    (value.nextCursor === null || value.plays.length > 0)
  );
}

export function isFootballMetric(value: unknown): value is FootballMetric {
  return (
    isRecord(value) &&
    ["category", "key", "label"].every((key) => typeof value[key] === "string") &&
    nullableNumber(value.value) &&
    nullableString(value.displayValue)
  );
}

function isPlayer(value: unknown): value is NflPlayer {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    isFootballId(value.id) &&
    typeof value.name === "string" &&
    typeof value.position === "string" &&
    Number.isInteger(value.season) &&
    Number(value.season) >= 1920 &&
    ["team", "height", "college", "headshot", "status"].every((key) =>
      nullableString(value[key]),
    ) &&
    [
      "jersey",
      "weight",
      "games",
      "passingYards",
      "passingTds",
      "interceptions",
      "rushingYards",
      "rushingTds",
      "receivingYards",
      "receivingTds",
      "receptions",
      "targets",
      "fantasyPoints",
      "rating",
    ].every((key) => nullableNumber(value[key])) &&
    (value.summaryMetrics === undefined ||
      (Array.isArray(value.summaryMetrics) &&
        value.summaryMetrics.length <= 32 &&
        value.summaryMetrics.every(isFootballMetric)))
  );
}

/** Validate the browser boundary before malformed records reach tables/charts. */
export function isPlayerSearchResult(value: unknown): value is PlayerSearchResult {
  return (
    isRecord(value) &&
    Array.isArray(value.players) &&
    value.players.length <= 50 &&
    value.players.every(isPlayer) &&
    Number.isSafeInteger(value.total) &&
    Number(value.total) >= value.players.length &&
    typeof value.hasMore === "boolean"
  );
}

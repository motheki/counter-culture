/** Final scores on the night they are played.
 *
 * The schedule file is rebuilt once a day, in the morning: a game that ends on
 * Saturday afternoon has no result in it until Sunday. ESPN's scoreboard holds
 * the result as the game ends, and both name a game by the same ESPN event id,
 * so a final the scoreboard reports completes the schedule row the file still
 * lists as unplayed. The file replaces it when it catches up: a row the file
 * already completed is never touched.
 *
 * A refresh applies the finals to the schedule rows it models (`overlayFinals`).
 * Between refreshes the scores check writes them into the stored season
 * instead (see ./results).
 *
 * Pure: no I/O and no clock. */
type Row = Record<string, unknown>;
type Json = Record<string, unknown>;

/** ESPN's scoreboard groups of Division I: FBS and FCS. Without a group the
 * scoreboard lists only the games it features. */
export const SCORE_GROUPS = [80, 81];
/** Days of results a refresh reads: a week of games, so results the scoreboard
 * supplied stay in place through any ordinary delay of the file. */
export const OVERLAY_DAYS = 7;
/** Days a scores check reads: the day a game kicks off, and the day before for
 * a check that runs after midnight Eastern. */
export const PROBE_DAYS = 2;
const DAY_MS = 86_400_000;

const object = (value: unknown): Json | null =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;
const array = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const id = (value: unknown): string | null => {
  const raw =
    typeof value === "number" || typeof value === "bigint"
      ? String(value)
      : typeof value === "string"
        ? value.trim()
        : "";
  return /^\d{1,12}$/.test(raw) ? raw : null;
};
const score = (value: unknown): number | null => {
  const raw = typeof value === "number" ? String(value) : typeof value === "string" ? value : "";
  return /^\d{1,3}$/.test(raw.trim()) ? Number(raw) : null;
};
const recorded = (value: unknown) =>
  (typeof value === "number" && Number.isFinite(value)) ||
  typeof value === "bigint" ||
  (typeof value === "string" && /^\d+$/.test(value.trim()));

export type FinalScore = {
  gameId: string;
  homeId: string;
  awayId: string;
  homePoints: number;
  awayPoints: number;
};

const eastern = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
/** The scoreboard's days (`YYYYMMDD`, US Eastern) ending with the one `now`
 * falls on, newest first. A game belongs to the day it kicks off. */
export function scoreDays(now: Date, count: number): string[] {
  const parts = Object.fromEntries(eastern.formatToParts(now).map((p) => [p.type, p.value]));
  const today = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
  return Array.from({ length: count }, (_, back) =>
    new Date(today - back * DAY_MS).toISOString().slice(0, 10).replaceAll("-", ""),
  );
}

/** One scoreboard payload → the games it reports as finished, with a score for
 * each side. An event that is malformed, unfinished or names no team is not a
 * final; the schedule row keeps whatever the file says. */
export function scoreboardFinals(payload: unknown): FinalScore[] {
  const finals: FinalScore[] = [];
  for (const raw of array(object(payload)?.events)) {
    const event = object(raw);
    const status = object(object(event?.status)?.type);
    if (!event || status?.completed !== true || status.name !== "STATUS_FINAL") continue;
    const sides = array(object(array(event.competitions)[0])?.competitors).map(object);
    const side = (homeAway: string) => {
      const found = sides.filter((entry) => entry?.homeAway === homeAway);
      return found.length === 1 ? found[0] : null;
    };
    const home = side("home");
    const away = side("away");
    const gameId = id(event.id);
    const homeId = id(object(home?.team)?.id);
    const awayId = id(object(away?.team)?.id);
    const homePoints = score(home?.score);
    const awayPoints = score(away?.score);
    if (!gameId || !homeId || !awayId || homePoints === null || awayPoints === null) continue;
    // Overtime decides every game: a scoreless final is a result ESPN does not hold.
    if (sides.length !== 2 || homePoints + awayPoints === 0) continue;
    finals.push({ gameId, homeId, awayId, homePoints, awayPoints });
  }
  return finals;
}

/** What a set of finals says, in a stable order: the text a digest is taken of.
 * A corrected score changes it; the order the scoreboard lists games in does not. */
export function finalsKey(finals: readonly FinalScore[]): string {
  return [
    ...new Set(
      finals.map((f) => `${f.gameId}:${f.homeId}=${f.homePoints},${f.awayId}=${f.awayPoints}`),
    ),
  ]
    .sort()
    .join("\n");
}

/** Complete the schedule rows the file lists as unplayed and the scoreboard
 * reports as final. Returns new rows and how many it completed; the input is
 * never mutated. A final that names other teams than its row is not applied. */
export function overlayFinals(
  schedule: readonly Row[],
  finals: readonly FinalScore[],
): { schedule: Row[]; completed: number } {
  const byGame = new Map(finals.map((final) => [final.gameId, final]));
  let completed = 0;
  const rows = schedule.map((row) => {
    if (row.completed === true && recorded(row.home_points) && recorded(row.away_points))
      return row;
    const final = byGame.get(id(row.game_id) ?? "");
    if (!final) return row;
    const points = new Map([
      [final.homeId, final.homePoints],
      [final.awayId, final.awayPoints],
    ]);
    const homePoints = points.get(id(row.home_id) ?? "");
    const awayPoints = points.get(id(row.away_id) ?? "");
    if (points.size !== 2 || homePoints === undefined || awayPoints === undefined) return row;
    completed++;
    return { ...row, completed: true, home_points: homePoints, away_points: awayPoints };
  });
  return { schedule: rows, completed };
}

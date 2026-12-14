/** Refresh cadences. One hourly cron runs `tick`, a mutation in the default
 * runtime that decides which upstream checks are due and schedules only those.
 * A check that is not due costs one small transaction instead of starting the
 * Node runtime, and each source is asked as often as it can change:
 *
 * - NFL: hourly while a game of the published schedule is being played (scores
 *   stay an hourly snapshot), every six hours for the rest of the season, once
 *   a day out of season.
 * - College football: daily in season, weekly out of season.
 * - Recruiting: daily around the signing periods, twice a week otherwise.
 *
 * Results do not wait on any of that. Through a game night both leagues are
 * asked for final scores every three hours (`GAME_NIGHT_HOURS`), whatever the
 * stored schedule says, so a game that ends on one is published within about
 * three hours of its final whistle and six of its kickoff. The NFL's game
 * nights are Thursday, Saturday, Sunday and Monday; college football is played
 * on every night of the week between August and January, and a night without a
 * game costs it one scoreboard read. A night with games costs a few documents
 * for each result: the college season itself is still replaced once a day.
 *
 * The policy functions are pure; `tick` only reads the clock and the stored
 * schedule. */
import { v, type Infer } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, type QueryCtx } from "./_generated/server";
import { defaultRetention } from "./compact";
import { activeSeason, Snapshot } from "./read";

const HOUR = 3_600_000;
/** A game is watched from kickoff until this long after it. Regulation and
 * overtime end within four hours; the rest covers a delayed start. */
export const LIVE_WINDOW_MS = 8 * HOUR;
/** A game with a day but no kickoff time is watched from noon Eastern (earliest
 * 16:00 UTC) until the last late game of that day would have been stored. */
const DAY_START_MS = 16 * HOUR;
const DAY_END_MS = 32 * HOUR;

/** UTC hours of the quiet in-season checks and of the single off-season one. */
export const NFL_QUIET_HOURS = [3, 9, 15, 21];
export const NFL_OFFSEASON_HOUR = 9;
/** UTC hour of the college football and recruiting checks. */
export const COLLEGE_HOUR = 11;
/** UTC hours of the results checks of one game night: early afternoon Eastern
 * on the day itself through the small hours after it, three hours apart. A
 * kickoff at noon Eastern ends before the 21:00 check and a late West Coast
 * one before the 09:00 check, in winter and in summer time. */
export const GAME_NIGHT_HOURS = [18, 21, 0, 3, 6, 9];
/** The NFL's game nights, as `getUTCDay` numbers the day they start on:
 * Thursday, Saturday, Sunday and Monday. */
export const NFL_GAME_DAYS = [4, 6, 0, 1];

/** The weekday a game night began on when `now` is one of its results checks,
 * else null. The hours after midnight UTC belong to the night before. */
export function gameNight(now: Date): number | null {
  const hour = now.getUTCHours();
  if (!GAME_NIGHT_HOURS.includes(hour)) return null;
  return (now.getUTCDay() + (hour < 12 ? 6 : 0)) % 7;
}

export type SlateGame = { date: string; final: boolean };

/** Whether a game of the stored schedule is in progress or has just ended
 * without its final score stored yet. */
export function nflLive(games: readonly SlateGame[], now: number): boolean {
  return games.some((game) => {
    if (game.final) return false;
    if (/^\d{4}-\d{2}-\d{2}$/.test(game.date)) {
      const day = Date.parse(`${game.date}T00:00:00Z`);
      return Number.isFinite(day) && now >= day + DAY_START_MS && now < day + DAY_END_MS;
    }
    const kickoff = Date.parse(game.date);
    return Number.isFinite(kickoff) && now >= kickoff && now < kickoff + LIVE_WINDOW_MS;
  });
}

/** August (rosters and the schedule settle) through the Super Bowl. */
export function nflInSeason(now: Date): boolean {
  const month = now.getUTCMonth();
  return month >= 7 || month === 0 || (month === 1 && now.getUTCDate() <= 20);
}

/** `slate` is the stored schedule of the season in progress, read only when the
 * answer depends on it; null (unknown) keeps the hourly check. */
export async function nflDue(
  now: Date,
  slate: () => Promise<readonly SlateGame[] | null>,
): Promise<boolean> {
  const hour = now.getUTCHours();
  if (!nflInSeason(now)) return hour === NFL_OFFSEASON_HOUR;
  if (NFL_QUIET_HOURS.includes(hour)) return true;
  // A floor under the schedule-driven check below: results of a game night are
  // asked for even when the stored schedule is wrong about when games are played.
  const night = gameNight(now);
  if (night !== null && NFL_GAME_DAYS.includes(night)) return true;
  const games = await slate();
  return games === null || nflLive(games, now.getTime());
}

/** Daily from August (the new season's files appear) through the January
 * bowls and title game; Mondays for the rest of the year. */
export function cfbDue(now: Date): boolean {
  if (now.getUTCHours() !== COLLEGE_HOUR) return false;
  const month = now.getUTCMonth();
  return month >= 7 || month === 0 || now.getUTCDay() === 1;
}

/** Every night of the season, August through the January title game: college
 * games are played on all seven, and bowls on any day of the week. */
export function cfbScoresDue(now: Date): boolean {
  const month = now.getUTCMonth();
  return gameNight(now) !== null && (month >= 7 || month === 0);
}

/** Daily through the early signing period (December) and the weeks around
 * February's signing day; Mondays and Thursdays otherwise. */
export function recruitingDue(now: Date): boolean {
  if (now.getUTCHours() !== COLLEGE_HOUR) return false;
  const month = now.getUTCMonth();
  const date = now.getUTCDate();
  const signing = month === 11 || (month === 0 && date >= 20) || (month === 1 && date <= 10);
  const weekday = now.getUTCDay();
  return signing || weekday === 1 || weekday === 4;
}

/** The published schedule of the NFL season in progress; null when there is
 * none or it cannot be read, which keeps the hourly check. */
async function nflSlate(ctx: QueryCtx, now: Date): Promise<SlateGame[] | null> {
  try {
    const ref = await activeSeason(ctx, defaultRetention(now).currentSeason);
    if (!ref) return null;
    const games = await new Snapshot(ctx, ref).games();
    return games.map((game) => ({
      date: game.date,
      final: game.completed ?? (game.homeScore !== null && game.awayScore !== null),
    }));
  } catch {
    return null;
  }
}

export const job = v.union(
  v.literal("nfl"),
  v.literal("cfb"),
  v.literal("cfbScores"),
  v.literal("recruiting"),
);

/** Schedule the upstream checks that are due this hour. Returns what it queued. */
export const tick = internalMutation({
  args: {},
  returns: v.array(job),
  handler: async (ctx) => {
    const now = new Date();
    const due: Infer<typeof job>[] = [];
    // The NFL check is inert without an explicit policy; do not start it at all.
    if (process.env.NFLVERSE_DAILY_POLICY && (await nflDue(now, () => nflSlate(ctx, now)))) {
      await ctx.scheduler.runAfter(0, internal.nflverse.refresh.daily, {});
      due.push("nfl");
    }
    // Inert until an operator has imported a college season.
    const college = cfbDue(now) || cfbScoresDue(now);
    if (college && (await ctx.db.query("cfbSeasons").first()) !== null) {
      if (cfbDue(now)) {
        await ctx.scheduler.runAfter(0, internal.cfb.ingest.daily, {});
        due.push("cfb");
      } else {
        await ctx.scheduler.runAfter(0, internal.cfb.ingest.scores, {});
        due.push("cfbScores");
      }
    }
    if (recruitingDue(now)) {
      await ctx.scheduler.runAfter(0, internal.cfb.recruiting.daily, {});
      due.push("recruiting");
    }
    return due;
  },
});

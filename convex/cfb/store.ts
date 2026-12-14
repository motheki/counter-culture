/** Generation lifecycle for college football seasons.
 *
 * A refresh writes a complete new generation, then `publish` flips
 * `cfbSeasons.active` in one transaction. Readers never see a half-written
 * season, and a failed refresh leaves the previous generation untouched. The
 * replaced generation is deleted afterwards in bounded follow-up mutations.
 *
 * The one write to a published generation is `applyFinals`: a night's results,
 * a few documents at a time, until the next refresh replaces the season. */
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalMutation, internalQuery, type MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { packJson } from "../pack";
import { completeGame, completeOverview, completeSchedule } from "./results";
import {
  type CfbBoxSides,
  counts,
  finalScore,
  game,
  gameBox,
  leaderCategory,
  overview,
  player,
  scoreDay,
  seasonSource,
  team,
} from "./schema";
import { overviewOf } from "./stored";

/** A Node action runs for at most ten minutes; an older writer is dead. */
export const LEASE_MS = 15 * 60 * 1000;
/** Documents deleted per cleanup transaction, by table. Team documents carry a
 * schedule, so they are swept in smaller pages. */
export const CLEANUP_PLAYERS = 400;
export const CLEANUP_TEAMS = 50;
export const CLEANUP_GAMES = 400;
/** Box scores carry every player line of a game (~10–20 KB each). */
export const CLEANUP_BOXES = 100;
/** Appended to the fingerprint of a generation that had results written in
 * place. No modeled season has this fingerprint, so no refresh is a no-op
 * against it. */
export const AMENDED = "+results";

async function writing(ctx: MutationCtx, generation: Id<"cfbGenerations">) {
  const doc = await ctx.db.get("cfbGenerations", generation);
  if (!doc || doc.state !== "writing") throw new Error("CFB_GENERATION_NOT_WRITABLE");
  return doc;
}

export const begin = internalMutation({
  args: { season: v.number(), fingerprint: v.string(), expected: counts },
  returns: v.union(
    v.object({
      outcome: v.literal("noop"),
      generation: v.id("cfbGenerations"),
    }),
    v.object({ outcome: v.literal("busy") }),
    v.object({
      outcome: v.literal("started"),
      generation: v.id("cfbGenerations"),
    }),
  ),
  handler: async (ctx, { season, fingerprint, expected }) => {
    const now = Date.now();
    const current = await ctx.db
      .query("cfbSeasons")
      .withIndex("by_season", (q) => q.eq("season", season))
      .unique();
    if (current?.active) {
      const active = await ctx.db.get("cfbGenerations", current.active);
      if (active?.fingerprint === fingerprint) {
        await ctx.db.patch("cfbSeasons", current._id, { checkedAt: now });
        return { outcome: "noop" as const, generation: active._id };
      }
    }
    const open = await ctx.db
      .query("cfbGenerations")
      .withIndex("by_season_and_state", (q) => q.eq("season", season).eq("state", "writing"))
      .take(8);
    if (open.some((doc) => now - doc.startedAt < LEASE_MS)) return { outcome: "busy" as const };
    for (const doc of open) {
      await ctx.db.patch("cfbGenerations", doc._id, {
        state: "failed",
        finishedAt: now,
      });
      await ctx.scheduler.runAfter(0, internal.cfb.store.cleanup, {
        generation: doc._id,
      });
    }
    const generation = await ctx.db.insert("cfbGenerations", {
      season,
      state: "writing",
      fingerprint,
      startedAt: now,
      finishedAt: null,
      expected,
      written: { teams: 0, players: 0, games: 0, boxes: 0 },
      bytes: 0,
    });
    return { outcome: "started" as const, generation };
  },
});

export const writeTeams = internalMutation({
  args: {
    generation: v.id("cfbGenerations"),
    docs: v.array(team),
    bytes: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, { generation, docs, bytes }) => {
    const target = await writing(ctx, generation);
    for (const doc of docs)
      await ctx.db.insert("cfbTeams", {
        generation,
        season: target.season,
        ...doc,
      });
    await ctx.db.patch("cfbGenerations", generation, {
      written: { ...target.written, teams: target.written.teams + docs.length },
      bytes: target.bytes + bytes,
    });
    return null;
  },
});

export const writePlayers = internalMutation({
  args: {
    generation: v.id("cfbGenerations"),
    docs: v.array(player),
    bytes: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, { generation, docs, bytes }) => {
    const target = await writing(ctx, generation);
    for (const doc of docs)
      await ctx.db.insert("cfbPlayers", {
        generation,
        season: target.season,
        ...doc,
      });
    await ctx.db.patch("cfbGenerations", generation, {
      written: {
        ...target.written,
        players: target.written.players + docs.length,
      },
      bytes: target.bytes + bytes,
    });
    return null;
  },
});

export const writeGames = internalMutation({
  args: {
    generation: v.id("cfbGenerations"),
    docs: v.array(game),
    bytes: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, { generation, docs, bytes }) => {
    const target = await writing(ctx, generation);
    for (const doc of docs)
      await ctx.db.insert("cfbGames", {
        generation,
        season: target.season,
        ...doc,
      });
    await ctx.db.patch("cfbGenerations", generation, {
      written: {
        ...target.written,
        games: (target.written.games ?? 0) + docs.length,
      },
      bytes: target.bytes + bytes,
    });
    return null;
  },
});

export const writeBoxes = internalMutation({
  args: {
    generation: v.id("cfbGenerations"),
    docs: v.array(gameBox),
    bytes: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, { generation, docs, bytes }) => {
    const target = await writing(ctx, generation);
    for (const { gameId, home, away } of docs)
      await ctx.db.insert("cfbGameBoxes", {
        generation,
        season: target.season,
        gameId,
        packed: packJson({ home, away } satisfies CfbBoxSides),
      });
    await ctx.db.patch("cfbGenerations", generation, {
      written: {
        ...target.written,
        boxes: (target.written.boxes ?? 0) + docs.length,
      },
      bytes: target.bytes + bytes,
    });
    return null;
  },
});

/** Write the season-level documents and flip the season to this generation. */
export const publish = internalMutation({
  args: {
    generation: v.id("cfbGenerations"),
    overview,
    leaders: v.array(leaderCategory),
    bytes: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, { generation, overview: summary, leaders, bytes }) => {
    const target = await writing(ctx, generation);
    if (
      target.written.teams !== target.expected.teams ||
      target.written.players !== target.expected.players ||
      (target.written.games ?? 0) !== (target.expected.games ?? 0) ||
      (target.written.boxes ?? 0) !== (target.expected.boxes ?? 0)
    )
      throw new Error("CFB_GENERATION_INCOMPLETE");
    const now = Date.now();
    const { season } = target;
    await ctx.db.insert("cfbOverviews", {
      generation,
      season,
      packed: packJson(summary),
    });
    await ctx.db.insert("cfbLeaders", {
      generation,
      season,
      packed: packJson(leaders),
    });
    await ctx.db.patch("cfbGenerations", generation, {
      state: "active",
      finishedAt: now,
      bytes: target.bytes + bytes,
    });
    // Derived, rebuildable views (typeahead index) follow the publication.
    await ctx.scheduler.runAfter(0, internal.search.sync.syncSeason, {
      league: "college",
      season,
    });
    const current = await ctx.db
      .query("cfbSeasons")
      .withIndex("by_season", (q) => q.eq("season", season))
      .unique();
    if (!current) {
      await ctx.db.insert("cfbSeasons", {
        season,
        active: generation,
        checkedAt: now,
      });
      return null;
    }
    await ctx.db.patch("cfbSeasons", current._id, {
      active: generation,
      checkedAt: now,
    });
    if (current.active) {
      await ctx.db.patch("cfbGenerations", current.active, {
        state: "retired",
        finishedAt: now,
      });
      await ctx.scheduler.runAfter(0, internal.cfb.store.cleanup, {
        generation: current.active,
      });
    }
    return null;
  },
});

/** Abandon a generation that failed mid-write. Never touches a published one. */
export const fail = internalMutation({
  args: { generation: v.id("cfbGenerations") },
  returns: v.null(),
  handler: async (ctx, { generation }) => {
    const doc = await ctx.db.get("cfbGenerations", generation);
    if (doc?.state !== "writing") return null;
    await ctx.db.patch("cfbGenerations", generation, {
      state: "failed",
      finishedAt: Date.now(),
    });
    await ctx.scheduler.runAfter(0, internal.cfb.store.cleanup, { generation });
    return null;
  },
});

/** Delete one bounded page of a retired or failed generation, then reschedule. */
export const cleanup = internalMutation({
  args: { generation: v.id("cfbGenerations") },
  returns: v.null(),
  handler: async (ctx, { generation }) => {
    const doc = await ctx.db.get("cfbGenerations", generation);
    if (!doc || (doc.state !== "retired" && doc.state !== "failed")) return null;
    const players = await ctx.db
      .query("cfbPlayers")
      .withIndex("by_generation_and_player", (q) => q.eq("generation", generation))
      .take(CLEANUP_PLAYERS);
    for (const row of players) await ctx.db.delete("cfbPlayers", row._id);
    let more = players.length === CLEANUP_PLAYERS;
    if (!more) {
      const boxes = await ctx.db
        .query("cfbGameBoxes")
        .withIndex("by_generation_and_game", (q) => q.eq("generation", generation))
        .take(CLEANUP_BOXES);
      for (const row of boxes) await ctx.db.delete("cfbGameBoxes", row._id);
      more = boxes.length === CLEANUP_BOXES;
    }
    if (!more) {
      const games = await ctx.db
        .query("cfbGames")
        .withIndex("by_generation_and_week", (q) => q.eq("generation", generation))
        .take(CLEANUP_GAMES);
      for (const row of games) await ctx.db.delete("cfbGames", row._id);
      more = games.length === CLEANUP_GAMES;
    }
    if (!more) {
      const teams = await ctx.db
        .query("cfbTeams")
        .withIndex("by_generation_and_team", (q) => q.eq("generation", generation))
        .take(CLEANUP_TEAMS);
      for (const row of teams) await ctx.db.delete("cfbTeams", row._id);
      more = teams.length === CLEANUP_TEAMS;
    }
    if (more) {
      await ctx.scheduler.runAfter(0, internal.cfb.store.cleanup, {
        generation,
      });
      return null;
    }
    for (const table of ["cfbOverviews", "cfbLeaders"] as const) {
      const rows = await ctx.db
        .query(table)
        .withIndex("by_generation", (q) => q.eq("generation", generation))
        .take(8);
      for (const row of rows) await ctx.db.delete(table, row._id);
    }
    await ctx.db.delete("cfbGenerations", generation);
    return null;
  },
});

/** What the season's active generation was built from, when recorded. */
export const source = internalQuery({
  args: { season: v.number() },
  returns: v.union(seasonSource, v.null()),
  handler: async (ctx, { season }) => {
    const current = await ctx.db
      .query("cfbSeasons")
      .withIndex("by_season", (q) => q.eq("season", season))
      .unique();
    const known = current?.source;
    return known && current.active === known.generation ? known : null;
  },
});

/** Record what the active generation was built from. A null source forgets it,
 * so the next check downloads. `scores` replaces what the scoreboard was last
 * seen to say; omitted, that is kept. No-op once the season has moved on. */
export const recordSource = internalMutation({
  args: {
    season: v.number(),
    generation: v.id("cfbGenerations"),
    source: v.union(seasonSource.omit("generation"), v.null()),
    scores: v.optional(v.array(scoreDay)),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const current = await ctx.db
      .query("cfbSeasons")
      .withIndex("by_season", (q) => q.eq("season", args.season))
      .unique();
    if (!current || current.active !== args.generation) return null;
    await ctx.db.patch("cfbSeasons", current._id, {
      source: args.source ? { ...args.source, generation: args.generation } : undefined,
      ...(args.scores ? { scores: args.scores } : {}),
    });
    return null;
  },
});

/** Complete the games of the published season that `finals` report as ended
 * (see ./results). One transaction: a game, its two teams and the standings
 * change together. A game that already has a result, or that the season does
 * not hold, is left alone. Returns the number of games completed.
 *
 * The season then differs from the sources it was built from, so its recorded
 * source is forgotten and the next daily check downloads and replaces it.
 * `scores` records what the scoreboard said, for the next scores check. */
export const applyFinals = internalMutation({
  args: {
    season: v.number(),
    finals: v.array(finalScore),
    scores: v.optional(v.array(scoreDay)),
  },
  returns: v.number(),
  handler: async (ctx, { season, finals, scores }) => {
    const current = await ctx.db
      .query("cfbSeasons")
      .withIndex("by_season", (q) => q.eq("season", season))
      .unique();
    const generation = current?.active;
    if (!current || !generation) return 0;
    const games: { before: Doc<"cfbGames">; after: Doc<"cfbGames"> }[] = [];
    const teams = new Map<string, Doc<"cfbTeams">>();
    // The scoreboard lists a game between the two subdivisions under both.
    const asked = new Set<string>();
    for (const final of finals) {
      if (asked.has(final.gameId)) continue;
      asked.add(final.gameId);
      // One row per generation that holds the game (see ../cfb `game`).
      const rows = await ctx.db
        .query("cfbGames")
        .withIndex("by_game", (q) => q.eq("gameId", final.gameId))
        .take(8);
      const before = rows.find((row) => row.generation === generation);
      const after = before && completeGame(before, final);
      if (!before || !after) continue;
      games.push({ before, after });
      for (const side of [after.home, after.away]) {
        if (!side.linked) continue;
        const team =
          teams.get(side.teamId) ??
          (await ctx.db
            .query("cfbTeams")
            .withIndex("by_generation_and_team", (q) =>
              q.eq("generation", generation).eq("teamId", side.teamId),
            )
            .unique());
        if (team) teams.set(side.teamId, completeSchedule(team, after));
      }
    }
    if (!games.length) {
      if (scores) await ctx.db.patch("cfbSeasons", current._id, { scores });
      return 0;
    }
    for (const { before, after } of games)
      await ctx.db.patch("cfbGames", before._id, {
        completed: after.completed,
        home: after.home,
        away: after.away,
      });
    for (const doc of teams.values())
      await ctx.db.patch("cfbTeams", doc._id, {
        schedule: doc.schedule,
        overall: doc.overall,
        conferenceRecord: doc.conferenceRecord,
        home: doc.home,
        away: doc.away,
        neutral: doc.neutral,
        pointsFor: doc.pointsFor,
        pointsAgainst: doc.pointsAgainst,
        games: doc.games,
      });
    const summary = await ctx.db
      .query("cfbOverviews")
      .withIndex("by_generation", (q) => q.eq("generation", generation))
      .unique();
    if (summary)
      await ctx.db.patch("cfbOverviews", summary._id, {
        packed: packJson(completeOverview(overviewOf(summary), games, [...teams.values()])),
      });
    const active = await ctx.db.get("cfbGenerations", generation);
    if (active && !active.fingerprint.endsWith(AMENDED))
      await ctx.db.patch("cfbGenerations", generation, {
        fingerprint: active.fingerprint + AMENDED,
      });
    await ctx.db.patch("cfbSeasons", current._id, {
      source: undefined,
      ...(scores ? { scores } : {}),
    });
    return games.length;
  },
});

/** What the scoreboard said of each day when it was last read for the season. */
export const scores = internalQuery({
  args: { season: v.number() },
  returns: v.array(scoreDay),
  handler: async (ctx, { season }) => {
    const current = await ctx.db
      .query("cfbSeasons")
      .withIndex("by_season", (q) => q.eq("season", season))
      .unique();
    return current?.scores ?? [];
  },
});

/** Upstream was confirmed unchanged without downloading it. False when the
 * season has moved on from the generation that was checked. */
export const confirm = internalMutation({
  args: { season: v.number(), generation: v.id("cfbGenerations") },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const current = await ctx.db
      .query("cfbSeasons")
      .withIndex("by_season", (q) => q.eq("season", args.season))
      .unique();
    if (!current || current.active !== args.generation) return false;
    await ctx.db.patch("cfbSeasons", current._id, { checkedAt: Date.now() });
    return true;
  },
});

/** True once an operator has imported any season; the daily job is inert before. */
export const tracked = internalQuery({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => (await ctx.db.query("cfbSeasons").first()) !== null,
});

const generationStatus = v.object({
  generation: v.id("cfbGenerations"),
  state: v.string(),
  fingerprint: v.string(),
  startedAt: v.number(),
  finishedAt: v.union(v.number(), v.null()),
  teams: v.number(),
  players: v.number(),
  games: v.number(),
  boxes: v.number(),
  bytes: v.number(),
});
/** Operator view of one season: the published generation and any in flight. */
export const status = internalQuery({
  args: { season: v.number() },
  returns: v.object({
    season: v.number(),
    checkedAt: v.union(v.number(), v.null()),
    active: v.union(generationStatus, v.null()),
    writing: v.array(generationStatus),
  }),
  handler: async (ctx, { season }) => {
    const current = await ctx.db
      .query("cfbSeasons")
      .withIndex("by_season", (q) => q.eq("season", season))
      .unique();
    const active = current?.active ? await ctx.db.get("cfbGenerations", current.active) : null;
    const open = await ctx.db
      .query("cfbGenerations")
      .withIndex("by_season_and_state", (q) => q.eq("season", season).eq("state", "writing"))
      .take(8);
    const view = (doc: NonNullable<typeof active>) => ({
      generation: doc._id,
      state: doc.state,
      fingerprint: doc.fingerprint,
      startedAt: doc.startedAt,
      finishedAt: doc.finishedAt,
      teams: doc.written.teams,
      players: doc.written.players,
      games: doc.written.games ?? 0,
      boxes: doc.written.boxes ?? 0,
      bytes: doc.bytes,
    });
    return {
      season,
      checkedAt: current?.checkedAt ?? null,
      active: active ? view(active) : null,
      writing: open.map(view),
    };
  },
});

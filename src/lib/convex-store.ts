/** Server adapter. All football reads and question execution live in Convex. */
import { ConvexHttpClient } from "convex/browser";
import { ConvexError } from "convex/values";
import type { FunctionArgs, FunctionReference, FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import { NflError } from "./nflread";
import { NflQuestionError } from "./nfl-question-parser";
import type { GamePlaysInput, PlayerSearchInput } from "./nfl-types";
import type { SuggestInput } from "./football/search";
let cached: { url: string; client: ConvexHttpClient } | undefined;
async function read<Q extends FunctionReference<"query", "public">>(
  reference: Q,
  args: FunctionArgs<Q>,
): Promise<FunctionReturnType<Q>> {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url) throw new NflError("NOT_CONFIGURED");
  if (!cached || cached.url !== url) cached = { url, client: new ConvexHttpClient(url) };
  try {
    return await cached.client.query(reference, args);
  } catch (error) {
    // This backend error is deliberately public; never forward Convex stack traces.
    if (error instanceof Error && /\bINVALID_OR_STALE_PLAY_CURSOR\b/.test(error.message))
      throw new NflError("INVALID_OR_STALE_PLAY_CURSOR", 400);
    if (
      error instanceof ConvexError &&
      error.data &&
      typeof error.data === "object" &&
      "status" in error.data &&
      error.data.status === 400 &&
      "code" in error.data &&
      "message" in error.data &&
      typeof error.data.code === "string" &&
      typeof error.data.message === "string"
    )
      throw new NflQuestionError(error.data.code, error.data.message);
    console.error("[convex] Football query failed");
    throw new NflError("BACKEND_UNAVAILABLE");
  }
}
const seasonArg = (season?: number) => (season === undefined ? {} : { season });
/** Ask for a player's published career record to be read and stored. False
 * when nothing was stored, for any reason: a profile never waits on it twice. */
async function readPlayerCareer(id: string) {
  if (!cached) return false;
  try {
    return await cached.client.action(api.careers.fetch.player, { id });
  } catch {
    console.error("[convex] Career record unavailable");
    return false;
  }
}
export function createConvexNflStore() {
  return {
    readPlayerCareer,
    getAvailableSeasons: () => read(api.football.seasons, {}),
    getDataSources: () => read(api.football.sources, {}),
    getDataset: (season?: number) => read(api.football.dataset, seasonArg(season)),
    getDirectory: (season?: number, kind: "games" | "teams" = "games") =>
      read(api.football.directory, { ...seasonArg(season), kind }),
    getTeams: (season: number) => read(api.football.teams, { season }),
    getTeam: (id: string, season: number) => read(api.football.team, { id, season }),
    getPlayerProfile: (id: string, season?: number) =>
      read(api.football.playerProfile, { id, ...seasonArg(season) }),
    getTeamProfile: (id: string, season?: number) =>
      read(api.football.teamProfile, { id, ...seasonArg(season) }),
    getPositionPeers: (season: number, group: string) =>
      read(api.football.positionPeers, { season, group }),
    getGameProfile: (id: string) => read(api.football.gameProfile, { id }),
    getLeaders: (input: FunctionArgs<typeof api.football.leaders>) =>
      read(api.football.leaders, input),
    getSnapshot: () => read(api.football.snapshot, {}),
    getGamePlays: (input: GamePlaysInput) => read(api.football.gamePlays, input),
    searchPlayers: (input: PlayerSearchInput) =>
      read(
        api.football.search,
        Object.fromEntries(
          Object.entries(input).filter(([, v]) => v !== undefined),
        ) as FunctionArgs<typeof api.football.search>,
      ),
  };
}
export const answerConvexQuestion = (question: string, season?: number) =>
  read(api.questions.ask, { question, ...seasonArg(season) });
/** Cross-league typeahead; `q` is passed through for Convex to normalize. */
export const suggestConvex = (input: SuggestInput) => read(api.search.suggest, input);

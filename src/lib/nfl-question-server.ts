import { answerConvexQuestion } from "./convex-store";
import { normalizeQuestionInput } from "./football/question-input";
import { CROSS_SEASON_TAG, footballCachePolicy, footballCacheTags } from "./football/cache-policy";
import { missingAs, requireFootballResult } from "./football/cache-result";
import { cached } from "./football/data-cache";

type QuestionInput = ReturnType<typeof normalizeQuestionInput>;
const cachedAnswer = cached(
  "nfl:answer",
  // An answer that spans seasons changes whenever the current one does.
  (input: QuestionInput) => ({
    life: footballCachePolicy(input.crossSeason ? undefined : input.season),
    tags: [...footballCacheTags(input.season), ...(input.crossSeason ? [CROSS_SEASON_TAG] : [])],
  }),
  async (input: QuestionInput) => {
    const result = requireFootballResult(await answerConvexQuestion(input.question, input.season));
    return requireFootballResult(result.rows.length || result.matches?.length ? result : null);
  },
);
export async function answerNflQuestion(question: string, season?: number) {
  const input = normalizeQuestionInput(question, season);
  const result = await missingAs(cachedAnswer(input), null);
  // Empty answers contain useful backend explanations. Re-read this rare negative
  // result outside the cache rather than persist it or synthesize a different DTO.
  return result ?? answerConvexQuestion(input.question, input.season);
}

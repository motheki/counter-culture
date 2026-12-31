import { defineHandler } from "void";
import { answerNflQuestion } from "@/lib/nfl-question-server";
import { NflQuestionError } from "@/lib/nfl-question-parser";
import { isNflQuestionResult } from "@/lib/nfl-question-types";
import { NflError, nflErrorResponse, publicSources } from "@/lib/nflread";
import { footballCacheControl } from "@/lib/football/cache-policy";
import { normalizeQuestionInput } from "@/lib/football/question-input";

export const GET = defineHandler(async (c) => {
  const request = c.req.raw;
  try {
    const params = new URL(request.url).searchParams;
    if (
      [...params.keys()].some(
        (key) => !["question", "season"].includes(key) || params.getAll(key).length !== 1,
      )
    )
      throw new NflQuestionError();
    const value = params.get("season");
    if (value !== null && !/^\d{4}$/.test(value)) throw new NflQuestionError();
    const input = normalizeQuestionInput(
      params.get("question") ?? "",
      value === null ? undefined : Number(value),
    );
    const result = publicSources(await answerNflQuestion(input.question, input.season));
    if (!isNflQuestionResult(result)) throw new NflError("INVALID_QUESTION_RESPONSE");
    return Response.json(result, {
      headers: {
        "Cache-Control":
          result.rows.length || result.matches?.length
            ? footballCacheControl(
                input.crossSeason || input.season === undefined ? undefined : result.season,
              )
            : "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return nflErrorResponse(error);
  }
});

export { OPTIONS, POST, PUT, PATCH, DELETE } from "@/lib/api-methods";

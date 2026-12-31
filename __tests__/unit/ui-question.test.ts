import { describe, expect, test } from "vite-plus/test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NflQuestion, QuestionAnswer } from "../../src/components/nfl-question";
import { validId, playerHref } from "../../src/components/nfl-ui";
import { isNflQuestionResult, type PublicQuestionResult } from "../../src/lib/nfl-question-types";

const answer: PublicQuestionResult = {
  title: "Test player receiving yards",
  season: 2023,
  metric: { key: "receivingYards", label: "Receiving yards" },
  rows: [
    {
      playerId: "00-0000001",
      name: "Test <Player>",
      team: "TEST",
      position: "WR",
      value: 0,
      rank: 1,
    },
  ],
  explanation: "Imported regular-season records only.",
  sources: [],
};

describe("football question UI", () => {
  test("only validated statistic rows and player choices reach the answer", () => {
    const row = answer.rows[0];
    const player = { ...row, season: 2023 };
    const choices = { ...answer, kind: "players", rows: [], matches: [player] };
    expect(isNflQuestionResult({ ...answer, sources: [{ name: "nflverse" }] })).toBe(true);
    expect(isNflQuestionResult(choices)).toBe(true);
    for (const invalid of [
      null,
      { ...answer, sources: [null] },
      { ...answer, metric: ["yards"] },
      { ...answer, rows: [{ ...row, value: null }] },
      { ...answer, rows: [{ ...row, value: Infinity }] },
      { ...answer, rows: [{ ...row, rank: "1" }] },
      { ...answer, rows: [{ ...row, playerId: "00-123" }] },
      { ...choices, matches: undefined },
      { ...choices, matches: [{ ...player, season: null }] },
      { ...choices, rows: [row] },
    ])
      expect(isNflQuestionResult(invalid)).toBe(false);
  });

  test("form communicates bounded question scope and selected season", () => {
    const html = renderToStaticMarkup(h(NflQuestion, { season: 2023 }));
    const labelId = /id="([^"]+)"[^>]*>Your football question<\//.exec(html)?.[1];
    expect(labelId).toBeTruthy();
    expect(html).toContain(`aria-labelledby="${labelId}"`);
    expect(html).toContain('aria-controls="football-answer"');
    expect(html).toContain("2023 unless you name a year");
    expect(html).toContain("Regular season");
    // Examples are compact chips that fill the input, not full-width buttons with arrows.
    expect(html).not.toContain("Find players, compare performances");
    expect(html).toContain('aria-label="Example questions"');
    expect(html).toContain('aria-label="Question syntax"');
    expect(html).toContain('aria-label="Ask"');
    expect(html).toContain('maxLength="200"');
  });

  test("answers preserve observed zero, escape source text, and link native player IDs", () => {
    const html = renderToStaticMarkup(h(QuestionAnswer, { result: answer }));
    expect(html).toContain("Test &lt;Player&gt;");
    expect(html).toContain('href="/nfl/players/00-0000001?season=2023"');
    expect(html).toMatch(/font-semibold">0<\/span>/);
    expect(html).toContain("2023 · REG");
    // The explanation is one info button away, not a paragraph under the title.
    expect(html).toContain('aria-label="About this answer"');
    expect(html).not.toMatch(/<p[ >]/);
  });

  test("missing answers remain empty rather than a zero statistic", () => {
    const html = renderToStaticMarkup(h(QuestionAnswer, { result: { ...answer, rows: [] } }));
    expect(html).toContain("No matching statistics");
    expect(html).not.toContain("<table");
  });

  test("questions expose advanced statistics and keep attributions on the sources page", () => {
    const html = renderToStaticMarkup(h(NflQuestion, { season: 2024 }));
    expect(html).toContain("Explore a statistic");
    expect(html).toContain('role="combobox"');
    expect(html).toContain("Compare Patrick Mahomes and Josh Allen");
    expect(html).not.toContain("How it works");
    expect(html).not.toContain("/methodology");
    expect(html).not.toContain("CC-BY");
  });
  test("ambiguous player choices link each identity to its observed season", () => {
    const html = renderToStaticMarkup(
      h(QuestionAnswer, {
        result: {
          ...answer,
          kind: "players",
          rows: [],
          matches: [
            {
              playerId: "00-0019596",
              name: "Tom Brady",
              position: "QB",
              team: "TB",
              season: 2022,
            },
          ],
        },
      }),
    );
    expect(html).toContain('href="/nfl/players/00-0019596?season=2022"');
    expect(html).toContain("Tom Brady");
    expect(html).not.toContain("No matching statistics");
  });

  test("native identifiers reach profiles while arbitrary paths remain invalid", () => {
    for (const id of ["00-0033873", "espn-1234", "2023_01_KC_DET", "3139477"])
      expect(validId(id)).toBe(true);
    for (const id of ["../../admin", "00-123", "2023_01_KC_DET/extra", "<script>"])
      expect(validId(id)).toBe(false);
    expect(playerHref("00-0033873", 2023)).toBe("/nfl/players/00-0033873?season=2023");
    expect(playerHref("00-0033873")).toBe("/nfl/players/00-0033873");
  });
});

import { expect, test } from "vite-plus/test";
import { readdirSync, readFileSync } from "node:fs";
import { KEPT_ID_SYSTEMS, slimLeagueData } from "../../scripts/build/slim-league-data";

const dist = new URL("../../node_modules/@sportsdataverse/sdvplot/dist/", import.meta.url);
const files = (league: string) =>
  readdirSync(dist)
    .filter((file) => new RegExp(`^${league}-[A-Z0-9]{8}\\.js$`).test(file))
    .map((file) => readFileSync(new URL(file, dist), "utf8"));
/** The rows a league file holds, one to a line; its `\xE9` is JSON's `\u00E9`. */
const rows = (code: string) =>
  code
    .split("\n")
    .filter((line) => line.startsWith("  {"))
    .map(
      (line) =>
        JSON.parse(line.replace(/,$/, "").replaceAll("\\x", "\\u00")) as Record<string, string>,
    );

for (const league of ["nfl", "cfb"])
  test(`${league}: chart colors, team filtering and ESPN ids survive the build`, () => {
    const sources = files(league);
    const holding = (kind: string) => sources.find((code) => code.includes(`/data/${kind}/`))!;
    expect(sources).toHaveLength(3);
    const teams = holding("teams");
    const colors = slimLeagueData(teams);
    expect(rows(colors)).toEqual(
      rows(teams).map(({ team_id, program, color_primary, color_secondary }) => ({
        team_id,
        program,
        color_primary,
        color_secondary,
      })),
    );
    expect(colors.length).toBeLessThan(teams.length / 2);
    expect(slimLeagueData(holding("marks"))).toBe("export const marks = [];\n");

    const all = rows(holding("aliases"));
    const slim = slimLeagueData(holding("aliases"));
    const kept = rows(slim);
    expect(kept).toEqual(all.filter((row) => KEPT_ID_SYSTEMS.has(row.id_system)));
    expect(slim.length).toBeLessThan(holding("aliases").length / 3);

    // What the full file resolved by ESPN id, the slim one resolves the same.
    const espn = (list: typeof all) =>
      list.filter((row) => row.id_system === "espn").map((row) => `${row.value}>${row.team_id}`);
    expect(espn(kept)).toEqual(espn(all));
    expect(espn(kept).length).toBeGreaterThanOrEqual(32);
  });

test("a file the package lays out another way stops the build", () => {
  expect(() => slimLeagueData("// src/data/venues/cfb.ts\nvar venues = [];\n")).toThrow();
  expect(() => slimLeagueData("var aliases = [];\n")).toThrow();
  expect(() =>
    slimLeagueData(
      '// src/data/teams/cfb.ts\nvar teams = [\n  { "team_id": "1", "program": "football" }\n];\n\nexport { teams };\n',
    ),
  ).toThrow();
  expect(() =>
    slimLeagueData(
      '// src/data/aliases/cfb.ts\nvar aliases = [{ "id_system": "espn" }];\n\nexport { aliases };\n',
    ),
  ).toThrow();
  expect(() =>
    slimLeagueData(
      '// src/data/aliases/cfb.ts\nvar aliases = [\n  { "id_system": "espn", "value": "1" }, { "id_system": "name" }\n  oops\n];\n\nexport { aliases };\n',
    ),
  ).toThrow();
});

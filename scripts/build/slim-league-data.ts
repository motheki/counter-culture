/**
 * sdvplot keeps three files for a league: its teams, every name and id a team
 * goes by in a dozen sources, and a record of every logo. The site asks it for
 * chart colors alone, by ESPN id, and a Worker that has just started read all
 * three before it could color its first chart: 2.6 MB for college football,
 * most of the cost of that first page. The build keeps what the colors need.
 */

/** The id systems `src/lib/football/team-colors.ts` resolves a team through. */
export const KEPT_ID_SYSTEMS = new Set(["espn", "team_id"]);

/** How sdvplot marks what a league file holds: `// src/data/aliases/cfb.ts`. */
const HOLDS = /^\/\/ src\/data\/([a-z]+)\/[a-z0-9_]+\.ts\n/;
/** One alias, on a line of its own, opening with the system it belongs to. */
const ALIAS = /^ {2}\{ "id_system": "([a-z0-9_]+)", .*\},?$/;

/**
 * sdvplot filters out leagues and conferences by program before looking up
 * team colors. Labels, locations and conference metadata are unused here.
 */
function colorRow(line: string) {
  // The package writes JS string escapes such as San Jos\xE9.
  const row: Record<string, unknown> = JSON.parse(
    line.replace(/,$/, "").replaceAll("\\x", "\\u00"),
  );
  const { team_id, program, color_primary, color_secondary } = row;
  if (
    typeof team_id !== "string" ||
    (program !== null && typeof program !== "string") ||
    (color_primary !== null && typeof color_primary !== "string") ||
    (color_secondary !== null && typeof color_secondary !== "string")
  )
    throw new Error("Unexpected team data in sdvplot.");
  return "  " + JSON.stringify({ team_id, program, color_primary, color_secondary });
}

/** Fail the build if the package changes its data layout. */
export function slimLeagueData(code: string): string {
  const holds = HOLDS.exec(code)?.[1];
  if (holds === "marks") return "export const marks = [];\n";
  if (holds !== "teams" && holds !== "aliases")
    throw new Error("A league data file is not teams, aliases or marks: see slim-league-data.ts.");

  const lines = code.trimEnd().split("\n");
  const [opening, closing, exported] = [lines[1], lines.at(-3), lines.at(-1)];
  if (opening !== `var ${holds} = [` || closing !== "];" || exported !== `export { ${holds} };`)
    throw new Error(`Unexpected sdvplot ${holds} layout.`);
  const rows = lines.slice(2, -3);
  if (holds === "teams") {
    if (!rows.length) throw new Error("No teams in sdvplot league data.");
    return [opening, rows.map(colorRow).join(",\n"), closing, exported, ""].join("\n");
  }
  const kept = rows.filter((line) => {
    const system = ALIAS.exec(line)?.[1];
    if (!system) throw new Error(`Not one alias to a line: ${line.slice(0, 80)}`);
    return KEPT_ID_SYSTEMS.has(system);
  });
  if (!kept.length) throw new Error("A league's aliases name none of the id systems kept.");
  return [opening, ...kept, closing, exported, ""].join("\n");
}

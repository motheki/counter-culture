/** Pages, components and API routes credit a publisher by name and say nothing
 * of how its data is collected or where it is kept. Acquisition and storage
 * belong in `src/lib` and `convex/`, which no browser receives as text. */
import { expect, test } from "vite-plus/test";
import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const internals: [name: string, pattern: RegExp][] = [
  ["the backend", /convex/i],
  ["the acquisition library", /sportsdataverse/i],
  ["a source file format", /parquet/i],
  ["a source repository or download", /github\.com|githubusercontent|releases\/download/i],
];

test("user-facing modules never name the backend or how data is acquired", () => {
  const found: string[] = [];
  for (const path of globSync("{pages,routes,src/components}/**/*.{ts,tsx}", { cwd: root })) {
    readFileSync(root + path, "utf8")
      .split("\n")
      .forEach((line, index) => {
        for (const [name, pattern] of internals)
          if (pattern.test(line)) found.push(`${path}:${index + 1} names ${name}`);
      });
  }
  // Name the publisher only ("NFL data from nflverse"). Read data through a
  // `src/lib/*-server.ts` module rather than importing the backend here.
  expect(found).toEqual([]);
});

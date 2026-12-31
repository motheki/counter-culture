/** The README is the only prose the repository keeps, and prose goes stale
 * without failing anything. Whatever it points at must exist, and it stays
 * short: a rule that a test, a type or a lint can hold belongs there instead. */
import { spawnSync } from "node:child_process";
import { expect, test } from "vite-plus/test";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const readme = readFileSync(`${root}README.md`, "utf8");
const { scripts } = JSON.parse(readFileSync(`${root}package.json`, "utf8"));
const spans = [...readme.matchAll(/`([^`\n]+)`/g)].map((match) => match[1]);
const MAX_BYTES = 1500;

test("the README is the only Markdown file, and stays short", () => {
  const listed = spawnSync("git", ["ls-files", "-z", "*.md", "*.mdc", "*.mdx"], {
    cwd: root,
    encoding: "utf8",
  });
  expect(listed.stdout.split("\0").filter(Boolean)).toEqual(["README.md"]);
  // Over the limit: turn the newest rule into a check, then delete its sentence.
  expect(Buffer.byteLength(readme)).toBeLessThanOrEqual(MAX_BYTES);
});

test("every script the README names is in package.json", () => {
  const named = [...readme.matchAll(/\bbun run ([a-z][\w:-]*)/g)].map((match) => match[1]);
  expect(named.filter((name) => !(name in scripts))).toEqual([]);
});

test("every file the README names exists", () => {
  const paths = spans.filter(
    (span) =>
      /^(?:src|convex|__tests__|scripts|public|\.github)\//.test(span) ||
      /^[\w.-]+\.(?:json|toml|ts|mjs|yml)$/.test(span),
  );
  expect(paths.filter((path) => !existsSync(root + path.replace(/\/$/, "")))).toEqual([]);
});

test("every page and anchor the README names exists", () => {
  const missing = spans
    .filter((span) => /^\/[a-z][\w/#-]*$/.test(span))
    .filter((span) => {
      const [route, anchor] = span.split("#");
      const page = [`${root}pages${route}/index.tsx`, `${root}pages${route}.tsx`].find((p) =>
        existsSync(p),
      );
      if (!page) return true;
      return anchor ? !readFileSync(page, "utf8").includes(`id="${anchor}"`) : false;
    });
  expect(missing).toEqual([]);
});

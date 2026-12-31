/** The repository is public. Nothing tracked may name a real deployment, a
 * hosting account or a local machine, and nothing sent to browsers may read the
 * backend's address. Real values live in the host's environment settings. */
import { spawnSync } from "node:child_process";
import { expect, test } from "vite-plus/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const listed = spawnSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" });
// Only tracked files are read, so an ignored local environment file is never opened.
const tracked = listed.stdout.split("\0").filter(Boolean);
// A lockfile holds package names and checksums, and nothing anyone wrote.
const text = tracked.filter(
  (path) =>
    !/\.(?:png|webp|ico|jpe?g|gif|woff2?)$/.test(path) && !/(?:^|\/)[^/]+\.lock$/.test(path),
);
const read = (path: string) => readFileSync(`${root}${path}`, "utf8");
const synthetic = (name: string) => /^synthetic(?:-|$)/i.test(name);

type Rule = {
  name: string;
  pattern: RegExp;
  /** Files the rule reads; every text file when omitted. */
  only?: (path: string) => boolean;
  allowed?: (match: RegExpExecArray) => boolean;
};
const rules: Rule[] = [
  {
    name: "backend host",
    pattern: /(\$\{[^}]+\}|[A-Za-z0-9-]+)\.convex\.(?:cloud|site)/g,
    allowed: (match) => match[1].startsWith("${") || synthetic(match[1]),
  },
  {
    name: "selected deployment",
    pattern: /\b(?:prod|dev|preview):([a-z]+-[a-z]+-\d+)/gi,
    allowed: (match) => synthetic(match[1]),
  },
  {
    // Deployment names are two words and a number. Styles in src/ and pages/ share the
    // shape, and so does the id of a defunct club (an upper-case team code and
    // the two-digit season it began, as in historical-BRK-30).
    name: "deployment-shaped name",
    pattern: /\b[A-Za-z]{3,}-[A-Za-z]{3,}-\d{1,4}\b/g,
    only: (path) => !path.startsWith("src/") && !path.startsWith("pages/"),
    allowed: (match) =>
      synthetic(match[0]) ||
      match[0] === "espn-history-1" ||
      /^historical-[A-Z]{3}-\d{2}$/.test(match[0]),
  },
  {
    name: "backend dashboard link",
    pattern: /dashboard\.convex\.dev\/[dt]\//g,
  },
  { name: "hosting deployment host", pattern: /[a-z0-9-]+\.vercel\.app/gi },
  {
    name: "hosting account identifier",
    pattern: /\b(?:team|prj)_[A-Za-z0-9]{16,}\b/g,
  },
  {
    name: "home directory path",
    pattern: /\/(?:Users|home)\/[A-Za-z0-9._-]+\//g,
  },
];

test("git is available and lists the repository", () => {
  expect(listed.status).toBe(0);
  expect(tracked).toContain("package.json");
});

test("no environment file, key or local tool state is tracked", () => {
  const forbidden =
    /(?:^|\/)\.env|\.(?:pem|key|p12|pfx)$|(?:^|\/)\.(?:vercel|convex|direnv|devenv)\//;
  expect(tracked.filter((path) => forbidden.test(path))).toEqual([]);
});

test("tracked files name only synthetic deployments, accounts and machines", () => {
  const found: string[] = [];
  for (const path of text) {
    const lines = read(path).split("\n");
    for (const rule of rules) {
      if (rule.only && !rule.only(path)) continue;
      lines.forEach((line, index) => {
        for (const match of line.matchAll(rule.pattern))
          if (!rule.allowed?.(match)) found.push(`${path}:${index + 1} ${rule.name}: ${match[0]}`);
      });
    }
  }
  expect(found).toEqual([]);
});

test("only server modules read the backend address or an operator secret", () => {
  const setting = /process\.env\.(?:NEXT_PUBLIC_CONVEX_\w+|CONVEX_\w+|CRON_SECRET)\b/;
  const exposed = tracked
    .filter((path) => /^(?:src|pages|routes|middleware)\/.*\.tsx?$/.test(path))
    .filter((path) => {
      const source = read(path);
      if (!setting.test(source)) return false;
      const server =
        /^routes\/api\/.*\.ts$/.test(path) ||
        /^src\/lib\/(?:convex-store|[\w-]+-server)\.ts$/.test(path);
      return !server || /^["']use client["'];?$/m.test(source);
    });
  expect(exposed).toEqual([]);
});

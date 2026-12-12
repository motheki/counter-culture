import { expect, test } from "vite-plus/test";
import { existsSync, readdirSync, readFileSync } from "node:fs";

const path = (name: string) => new URL(`../../${name}`, import.meta.url);
const read = (name: string) => readFileSync(path(name), "utf8");

test("the Cloudflare CLI builds, serves and deploys the site, and nothing deploys the backend", () => {
  const { scripts } = JSON.parse(read("package.json"));
  // The installed `cf`, at the version the lockfile holds: a release that
  // came out overnight does not reach a deploy unreviewed.
  expect(scripts.dev).toBe("cf dev");
  expect(scripts.build).toBe("cf build");
  expect(scripts.deploy).toBe("cf deploy");
  expect(scripts.previews).toBe("cf previews deploy");
  expect(Object.values<string>(scripts).filter((script) => /convex deploy/.test(script))).toEqual(
    [],
  );
});

test("Bun installs the dependencies, from the one lockfile", () => {
  // Cloudflare's build picks the package manager by the lockfile it finds,
  // and the Bun version by this field.
  expect(JSON.parse(read("package.json")).packageManager).toMatch(/^bun@\d+\.\d+\.\d+$/);
  expect(existsSync(path("bun.lock"))).toBe(true);
  for (const other of ["bun.lockb", "pnpm-lock.yaml", "package-lock.json", "yarn.lock"])
    expect(existsSync(path(other))).toBe(false);
});

test("the build runs `cf` on a pinned Node.js", () => {
  // `cf` does not load `cloudflare.config.ts` when Bun is the runtime. Cloudflare's
  // build and CI both install the Node.js this file names.
  expect(read(".node-version").trim()).toMatch(/^\d+\.\d+\.\d+$/);
});

test("one Worker config describes the deployment", () => {
  expect(existsSync(path("cloudflare.config.ts"))).toBe(true);
  for (const other of ["wrangler.toml", "wrangler.json", "wrangler.jsonc", "vercel.json"])
    expect(existsSync(path(other))).toBe(false);
});

test("the Worker answers on the site's own domain only, and binds no cache store", () => {
  const config = read("cloudflare.config.ts");
  expect(config).toMatch(/name: "counter-culture"/);
  expect(config).toMatch(/domains: \["counter-culture\.cc"\]/);
  expect(config).toMatch(/workersDev: false/);
  expect(config).toMatch(/previewUrls: false/);
  expect(config).not.toMatch(/bindings\.(?:r2|kv|durableObject)\(/);
  expect(read("vite.config.ts")).not.toMatch(/cache:/);
});

test("Cloudflare keeps marked responses, and public files never start the Worker", () => {
  const config = read("cloudflare.config.ts");
  expect(config).toMatch(/cache: \{ enabled: true \}/);
  // The entry marks each response; vinext's own handler marks none.
  expect(config).toMatch(/entrypoint: "\.\/src\/worker\.ts"/);
  expect(read("src/worker.ts")).toMatch(/from "vinext\/server\/fetch-handler"/);
  const first = /runWorkerFirst: \[([^\]]*)\]/.exec(config)?.[1] ?? "";
  const excluded = [...first.matchAll(/"!(\/[^"*]+)"/g)].map((match) => match[1]);
  expect(excluded.length).toBeGreaterThan(0);
  for (const file of excluded) expect(existsSync(path(`public${file}`))).toBe(true);
  expect(first).toMatch(/"!\/brand\/\*"/);
});

test("the operator secret is a Worker secret, and no script loads an env file", () => {
  expect(read("cloudflare.config.ts")).toMatch(/CRON_SECRET: bindings\.secret\(\)/);
  const { scripts, dependencies, devDependencies } = JSON.parse(read("package.json"));
  const loaders = Object.keys({ ...dependencies, ...devDependencies }).filter((name) =>
    /dotenv/.test(name),
  );
  expect(loaders).toEqual([]);
  expect(Object.values<string>(scripts).filter((script) => /dotenv|\.env/.test(script))).toEqual(
    [],
  );
});

test("the Worker carries team data for the leagues the charts color, and no others", () => {
  const config = read("vite.config.ts");
  const quoted = (text = "") => [...text.matchAll(/"([a-z_]+)"/g)].map((match) => match[1]).sort();
  const kept = quoted(/COLOR_LEAGUES = new Set\(\[([^\]]*)\]\)/.exec(config)?.[1]);
  const drawn = quoted(
    /type ColorLeague = ([^;]+);/.exec(read("src/lib/football/team-colors.ts"))?.[1],
  );
  expect(kept).toEqual(["cfb", "nfl"]);
  // A league the charts ask for and the build leaves out would lose its colors
  // without an error: the caller falls back to neutral ones.
  expect(kept).toEqual(drawn);
  expect(config).toMatch(/\[\s*colorLeaguesOnly\(\),/);

  // The build tells a league's files by their names. Were the package to name
  // them another way, every league would be uploaded again.
  const files = readdirSync(path("node_modules/@sportsdataverse/sdvplot/dist"));
  const leagueFile = /^([a-z0-9_]+)-[A-Z0-9]{8}\.js$/;
  const leagues = files.flatMap((file) => leagueFile.exec(file)?.[1] ?? []);
  for (const league of kept) expect(leagues.filter((name) => name === league)).toHaveLength(3);
  expect(new Set(leagues).size).toBeGreaterThan(20);
});

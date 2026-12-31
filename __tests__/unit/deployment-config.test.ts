import { expect, test, vi } from "vite-plus/test";
import { existsSync, readdirSync, readFileSync } from "node:fs";

const path = (name: string) => new URL(`../../${name}`, import.meta.url);
const read = (name: string) => readFileSync(path(name), "utf8");

test("Void deploys only the Worker", () => {
  const { scripts } = JSON.parse(read("package.json"));
  expect(scripts.deploy).toBe("void deploy --platform cloudflare");
  expect(scripts.previews).toBe(
    "CLOUDFLARE_PREVIEW_BUILD=true vp build && cf previews deploy --prebuilt",
  );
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

test("Cloudflare and CI use the same pinned Node.js", () => {
  expect(read(".node-version").trim()).toMatch(/^\d+\.\d+\.\d+$/);
});

test("one Void config owns the Worker, the custom domain and response caching", async () => {
  const { default: config } = await import("../../void.config");
  expect(config.cloudflare).toMatchObject({
    name: "counter-culture",
    routes:
      process.env.CLOUDFLARE_PREVIEW_BUILD === "true"
        ? []
        : [{ pattern: "counter-culture.cc", custom_domain: true }],
    workers_dev: false,
    preview_urls: false,
    exports: { default: { type: "worker", cache: { enabled: true } } },
    version_metadata: { binding: "VERSION" },
  });
  expect(config.cloudflare).not.toHaveProperty("kv_namespaces");
  expect(config.inference?.bindings?.kv).toBe(false);
  expect(config.routing?.isr).toBe(false);
  expect(config.cloudflare).not.toHaveProperty("r2_buckets");
  for (const other of [
    "cloudflare.config.ts",
    "wrangler.toml",
    "wrangler.json",
    "wrangler.jsonc",
    "vercel.json",
  ])
    expect(existsSync(path(other))).toBe(false);
});

test("only a configured production build binds the existing public cache", async () => {
  const id = "ab".repeat(16);
  const load = async (preview: boolean, cacheId: string | undefined) => {
    vi.stubEnv("CLOUDFLARE_PREVIEW_BUILD", String(preview));
    vi.stubEnv("PUBLIC_CACHE_KV_ID", cacheId);
    vi.resetModules();
    return (await import("../../void.config")).default;
  };
  try {
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://fixture.invalid");
    const production = await load(false, id);
    expect(production.cloudflare?.kv_namespaces).toEqual([{ binding: "KV", id }]);
    expect(production.inference?.bindings?.kv).toBe(true);
    for (const config of [await load(true, id), await load(false, undefined)]) {
      expect(config.cloudflare).not.toHaveProperty("kv_namespaces");
      expect(config.inference?.bindings?.kv).toBe(false);
    }
    await expect(load(false, "local")).rejects.toThrow("PUBLIC_CACHE_KV_ID");
  } finally {
    vi.unstubAllEnvs();
    vi.resetModules();
  }
});

test("the operator endpoints read their secret from the Worker binding", () => {
  expect(read("env.ts")).toContain("CRON_SECRET:");
  for (const file of ["routes/api/cron/nfl.ts", "routes/api/nfl/revalidate.ts"])
    expect(read(file)).toContain("c.env.CRON_SECRET");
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

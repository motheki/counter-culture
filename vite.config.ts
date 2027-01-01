import { voidReact } from "@void/react/plugin";
import { voidPlugin } from "void";
import { defineConfig, loadEnv, type Plugin } from "vite-plus";
import { slimLeagueData } from "./scripts/build/slim-league-data";

/** The leagues `src/lib/football/team-colors.ts` loads. */
const COLOR_LEAGUES = new Set(["nfl", "cfb"]);
const LEFT_OUT = "\0sdvplot-league-left-out";
const LEFT_OUT_ID = /^\0sdvplot-league-left-out$/;
/** How sdvplot names a data file: `./cfb-P3SHEYRZ.js`. */
const LEAGUE_FILE = /^\.\/([a-z0-9_]+)-[A-Z0-9]{8}\.js$/;

/**
 * sdvplot keeps each league's teams in files it imports on demand, some forty
 * leagues in all. A Worker uploads every file it could import, and those made
 * up most of its size, so only the leagues this site draws are kept. Loading
 * another one fails with the reason, rather than answering as if it had no teams.
 */
function colorLeaguesOnly(): Plugin {
  return {
    name: "sdvplot-color-leagues",
    enforce: "pre",
    resolveId: {
      filter: { id: LEAGUE_FILE },
      handler(source, importer) {
        if (!importer?.includes("/@sportsdataverse/sdvplot/dist/")) return;
        const data = LEAGUE_FILE.exec(source)?.[1];
        if (data && data !== "chunk" && !COLOR_LEAGUES.has(data)) return LEFT_OUT;
      },
    },
    load: {
      filter: { id: LEFT_OUT_ID },
      handler: () =>
        'throw new Error("This league\'s team data is left out of the build: see vite.config.ts.");',
    },
  };
}

/** A league's data file in sdvplot's package, and the league it is for. */
const LEAGUE_DATA = /\/@sportsdataverse\/sdvplot\/dist\/([a-z0-9_]+)-[A-Z0-9]{8}\.js$/;

/** The leagues that are kept carry only what chart colors are read from. */
function slimColorLeagues(): Plugin {
  return {
    name: "sdvplot-slim-league-data",
    transform: {
      filter: { id: LEAGUE_DATA },
      handler(code, id) {
        const league = LEAGUE_DATA.exec(id)?.[1];
        if (!league || !COLOR_LEAGUES.has(league)) return;
        return { code: slimLeagueData(code), map: null };
      },
    },
  };
}

/**
 * Void reserves one of Cloudflare's 100 routing rules for the Worker. If the
 * JS chunks no longer fit, they all lose asset bypass and immutable headers.
 * Extend Void's first-load groups after it sets them so the shell stays split
 * from lazy pages. Cap both chunk size and the cost of repeated copies.
 */
function inlineSmallChunks(): Plugin {
  return {
    name: "inline-small-chunks",
    apply: "build",
    enforce: "post",
    applyToEnvironment: (environment) => environment.name === "client",
    outputOptions(output) {
      if (typeof output.codeSplitting === "object") {
        output.codeSplitting.inlineChunks = { maxSize: 8192, maxDuplicatedSize: 8192 };
      }
    },
  };
}

/** Generated code and build output: neither formatted nor linted. */
const generated = [
  "convex/_generated/**",
  "void.lock.json",
  ".cloudflare/**",
  ".void/**",
  ".wrangler/**",
  ".void-wrangler.jsonc",
  "dist/**",
  "data/**",
  "coverage/**",
];

/** The tests run outside the site's build: `vp test` sets this before it
 * reads the config. */
const testing = process.env.VITEST === "true";

/** Every suite is offline: the setup file refuses live settings and drops
 * credentials before a test runs. */
const offline = ["./__tests__/setup.ts"];

export default defineConfig(({ mode }) => {
  // Keep the existing Workers Builds variable server-side. A preview without
  // the production setting still serves the shell and unavailable states.
  const url = loadEnv(mode, process.cwd(), "NEXT_PUBLIC_CONVEX_URL").NEXT_PUBLIC_CONVEX_URL;
  return {
    plugins: testing
      ? []
      : [
          colorLeaguesOnly(),
          slimColorLeagues(),
          voidPlugin(),
          voidReact({ viewTransitions: false }),
          inlineSmallChunks(),
        ],
    // Skip unused re-exports in large, side-effect-free packages such as Lucide.
    build: { rolldownOptions: { experimental: { lazyBarrel: true } } },
    resolve: { tsconfigPaths: true },
    environments: testing
      ? undefined
      : {
          void_worker: {
            define: { "process.env.NEXT_PUBLIC_CONVEX_URL": JSON.stringify(url ?? "") },
          },
        },
    test: {
      // A mock keeps its calls until a test clears them, as these suites were
      // written: an assertion that nothing was called then covers the setup too.
      clearMocks: false,
      projects: [
        {
          extends: true,
          test: {
            name: "unit",
            include: ["__tests__/{unit,integration}/**/*.test.ts"],
            setupFiles: offline,
          },
        },
        {
          extends: true,
          test: {
            name: "convex",
            include: ["__tests__/convex/**/*.test.ts"],
            setupFiles: offline,
            testTimeout: 30_000,
          },
        },
        {
          extends: true,
          test: {
            name: "ui",
            include: ["__tests__/ui/**/*.test.tsx"],
            environment: "jsdom",
            setupFiles: [...offline, "./__tests__/ui/setup.ts"],
          },
        },
      ],
    },
    fmt: { ignorePatterns: generated },
    lint: {
      plugins: ["eslint", "typescript", "unicorn", "oxc", "react", "jsx-a11y"],
      ignorePatterns: generated,
      options: { typeAware: true, typeCheck: true },
      // Rules the code was not written against. Turn one on with its fixes.
      rules: {
        "no-useless-escape": "off",
        "no-setter-return": "off",
        "jsx-a11y/click-events-have-key-events": "off",
        "jsx-a11y/label-has-associated-control": "off",
        "jsx-a11y/no-interactive-element-to-noninteractive-role": "off",
        "jsx-a11y/no-noninteractive-element-interactions": "off",
        "jsx-a11y/no-redundant-roles": "off",
        "jsx-a11y/prefer-tag-over-role": "off",
        "unicorn/no-new-array": "off",
        "unicorn/no-useless-spread": "off",
        "unicorn/prefer-string-starts-ends-with": "off",
        "typescript/no-base-to-string": "off",
        "typescript/no-meaningless-void-operator": "off",
        "typescript/no-misused-spread": "off",
        "typescript/no-redundant-type-constituents": "off",
        "typescript/restrict-template-expressions": "off",
      },
      overrides: [
        {
          // Vitest types `expect(...).rejects`, module mocks and spied methods
          // in ways these rules misread; tests also mock an element or two bare.
          files: ["__tests__/**"],
          rules: {
            "typescript/await-thenable": "off",
            "typescript/unbound-method": "off",
            "typescript/no-floating-promises": "off",
            "typescript/require-array-sort-compare": "off",
            "jsx-a11y/anchor-has-content": "off",
          },
        },
      ],
    },
  };
});

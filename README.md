# Counter Culture

An NFL and college football statistics explorer built with React and Convex, served from a Cloudflare Worker by vinext.

## Development

Use Bun, and the Node.js in `.node-version`: `cf` and `vp` (Vite+, which also runs the tests) run on it.

```sh
bun install
bun run dev          # cf dev: the site in the Workers runtime
bun run build        # cf build: the Worker and its static files
bunx vp preview      # serve that build locally
bun run format       # vp fmt, at 100 columns
bun run check        # formatting, lint, types and the offline test suites
bun run deploy       # cf deploy by hand
```

A push to `master` builds and deploys to counter-culture.cc. `cloudflare.config.ts` is the whole deployment, and no tracked file holds a setting. Cached data lives in the Worker's memory. `CRON_SECRET` is a Worker secret (`.dev.vars` locally). The backend address, `NEXT_PUBLIC_CONVEX_URL`, is compiled in: a build variable on Cloudflare; by hand the shell's value wins, then `.env.production.local`, then `.env.local`.

The test suites use synthetic data and reach no deployment. `package.json` lists the single-suite scripts and the `data:*` operator commands.

## What the checks cannot see

- A missing statistic is unknown, never zero.
- Pages and API responses credit a publisher by name and say nothing of how its data is acquired.
- A deploy by hand beside a development `.env.local`, without the production address in the shell, ships the development backend.

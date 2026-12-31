# Counter Culture

Explore NFL and college football statistics. [Void](https://void.cloud/reference/structure) serves React pages from Cloudflare Workers. Convex supplies the data.

## Development

Use Bun and the Node.js version in `.node-version`. Set `NEXT_PUBLIC_CONVEX_URL` in the shell or local `.env`. Only the Worker reads it. Operator routes require the `CRON_SECRET` Worker secret.

```sh
bun install --frozen-lockfile
bun run dev        # vp dev
bun run check      # types, formatting, lint and offline tests
bun run build      # vp build
bun run start      # vp preview
bun run test:browser
```

Pair each view in `pages/` with its server loader (e.g. `pages/index.server.ts`). HTTP handlers live in `routes/api/`, request policy in `middleware/`, shared code in `src/` and static files in `public/`.

## Deployment

Cloudflare runs `bun run previews` for branches and `bun run deploy` on `master`. [Void](https://void.cloud/integrations/cloudflare) deploys the Worker at counter-culture.cc using `void.config.ts`. Set the production backend address in Workers Builds. Never deploy a development address.

Set `PUBLIC_CACHE_KV_ID` on master for [Void KV](https://void.cloud/guide/kv) to share public snapshots and past seasons. Previews and builds without it use memory. Workers Cache handles pages.

Request review on ready PRs with `@codex review`. A missing statistic is unknown, never zero. Credit publishers by name only.

# Counter Culture

Explore NFL and college football statistics. [Void](https://void.cloud/reference/structure) serves React pages from Cloudflare Workers. Convex supplies the data.

## Development

Use Bun and the Node.js version in `.node-version`. Set `NEXT_PUBLIC_CONVEX_URL` in the shell or local `.env`. Only the Worker build reads it. Operator routes require the `CRON_SECRET` Worker secret, set locally in `.env` when needed.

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

Cloudflare runs `bun run previews` for branches and `bun run deploy` on `master`. [Void](https://void.cloud/integrations/cloudflare) deploys the Worker at counter-culture.cc using `void.config.ts`. Production needs the backend address in Workers Builds. A preview without it shows unavailable states. Never deploy with a development address.

Request review on ready PRs with `@codex review`. A missing statistic is unknown, never zero. Credit publishers by name only.

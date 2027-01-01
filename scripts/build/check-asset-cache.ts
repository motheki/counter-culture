import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

// Check the deployable Worker output. One extra JS chunk can cause Void to
// omit the entire set of exceptions for fingerprinted assets.
const worker = ".cloudflare/output/v1/workers/default";
const config = JSON.parse(readFileSync(`${worker}/worker.config.json`, "utf8"));
const rules = new Set<string>(config.assets.runWorkerFirst);
const headers = readFileSync(`${worker}/assets/_headers`, "utf8");
const files = readdirSync(`${worker}/assets/assets`).filter((name) =>
  /\.(js|css|woff2)$/.test(name),
);

assert(
  files.some((name) => name.endsWith(".js")),
  "Missing client JavaScript",
);
assert(
  files.some((name) => name.endsWith(".css")),
  "Missing client CSS",
);
for (const name of files) {
  const path = `/assets/${name}`;
  assert(rules.has(`!${path}`), `${path} would invoke the Worker`);
  assert(
    headers.includes(`${path}\n  Cache-Control: public, max-age=31536000, immutable`),
    `${path} is missing immutable caching`,
  );
}
console.log(`Verified asset bypass and immutable caching for ${files.length} files.`);

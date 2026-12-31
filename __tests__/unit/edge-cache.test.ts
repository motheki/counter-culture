import { expect, test } from "vite-plus/test";
import {
  ASK_EACH_TIME,
  EDGE_HEADER,
  KEPT,
  KEPT_SETTLED,
  edgeLifetime,
  keptAtEdge,
  withEdgeCache,
} from "../../src/lib/edge-cache";

const get = (path: string, method = "GET") =>
  new Request(`https://site.example${path}`, { method });
const answer = (status: number, headers: Record<string, string> = {}) =>
  new Response(status === 200 ? "page" : null, { status, headers });

test("a page, a missing page and a redirect are kept, each under its own address", () => {
  for (const status of [200, 404, 307, 308])
    expect(keptAtEdge(get("/nfl/leaders?season=2026"), answer(status))).toBe(true);
  expect(keptAtEdge(get("/", "HEAD"), answer(200))).toBe(true);
});

test("a refusal, an error and an answer to anything but a read are never kept", () => {
  // A declared bot's 403 would otherwise answer the next visitor to that page.
  for (const status of [401, 403, 429, 500, 503])
    expect(keptAtEdge(get("/college"), answer(status))).toBe(false);
  expect(keptAtEdge(get("/nfl", "POST"), answer(200))).toBe(false);
  expect(keptAtEdge(get("/nfl"), answer(200, { "set-cookie": "a=b" }))).toBe(false);
});

test("the API and built files keep the lifetimes they set themselves", () => {
  const own = { "cache-control": "public, max-age=60, s-maxage=300" };
  for (const path of ["/api/nfl?season=2026", "/assets/app.js"]) {
    const response = answer(200, own);
    expect(withEdgeCache(get(path), response)).toBe(response);
  }
});

test("a kept page tells Cloudflare how long and the browser to ask each time", async () => {
  const rendered = answer(200, {
    vary: "X-VoidPages, X-VoidPages-Version",
  });
  const kept = withEdgeCache(get("/nfl/players/00-0000001?season=2026"), rendered);
  expect(kept.headers.get(EDGE_HEADER)).toBe(KEPT);
  expect(kept.headers.get("cache-control")).toBe(ASK_EACH_TIME);
  // Cloudflare keeps a page and its navigation payload apart by this header.
  expect(kept.headers.get("vary")).toBe("X-VoidPages, X-VoidPages-Version");
  expect(await kept.text()).toBe("page");

  const stream = answer(200, {
    "cache-control": "no-store",
    "content-type": "application/x-ndjson",
  });
  expect(withEdgeCache(get("/nfl/leaders"), stream)).toBe(stream);
  const refused = answer(403, { "cache-control": "no-store" });
  expect(withEdgeCache(get("/college"), refused)).toBe(refused);
});

test("a finished season's page is kept a day, the current season's five minutes", () => {
  const december2026 = new Date(Date.UTC(2026, 11, 15));
  const january2027 = new Date(Date.UTC(2027, 0, 20));
  expect(KEPT_SETTLED).toBe("public, max-age=86400, stale-while-revalidate=518400");
  expect(edgeLifetime(get("/nfl/players/00-0000001?season=2024"), december2026)).toBe(KEPT_SETTLED);
  expect(edgeLifetime(get("/college/teams?season=2025&tab=roster"), december2026)).toBe(
    KEPT_SETTLED,
  );
  expect(edgeLifetime(get("/nfl/leaders?season=2026"), december2026)).toBe(KEPT);
  // The playoffs keep the season current through February.
  expect(edgeLifetime(get("/nfl/leaders?season=2026"), january2027)).toBe(KEPT);
  // No season means the latest one, and an odd one is answered as rendered.
  for (const path of ["/nfl", "/nfl?season=24", "/nfl?season=2024&season=2025"])
    expect(edgeLifetime(get(path), december2026)).toBe(KEPT);

  const kept = withEdgeCache(get("/nfl/games?season=2023"), answer(200), december2026);
  expect(kept.headers.get(EDGE_HEADER)).toBe(KEPT_SETTLED);
});

test("game details follow the season in the NFL game ID, while the schedule follows its query", () => {
  const playoffs = new Date("2027-01-20");
  expect(edgeLifetime(get("/nfl/games/2025_14_ATL_CLE"), playoffs)).toBe(KEPT_SETTLED);
  expect(edgeLifetime(get("/nfl/games/2026_14_ATL_CLE?season=2025"), playoffs)).toBe(KEPT);
  expect(edgeLifetime(get("/nfl/games/401234567"), playoffs)).toBe(KEPT);
  expect(edgeLifetime(get("/nfl/games?season=2025"), playoffs)).toBe(KEPT_SETTLED);
});

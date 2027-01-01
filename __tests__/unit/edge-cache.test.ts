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

test("a page and a redirect are kept, each under its own address", () => {
  for (const status of [200, 307, 308])
    expect(keptAtEdge(get("/nfl/leaders?season=2026"), answer(status))).toBe(true);
  expect(keptAtEdge(get("/", "HEAD"), answer(200))).toBe(true);
});

test("a refusal, an error and an answer to anything but a read are never kept", () => {
  // A declared bot's 403 would otherwise answer the next visitor to that page.
  for (const status of [401, 403, 404, 429, 500, 503])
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

test("current pages allow short browser reuse and background revalidation", async () => {
  const rendered = answer(200, {
    vary: "X-VoidPages, X-VoidPages-Version",
  });
  const kept = withEdgeCache(get("/nfl/players/00-0000001?season=2026"), rendered);
  expect(kept.headers.get(EDGE_HEADER)).toBe(KEPT);
  expect(kept.headers.get("cache-control")).toBe("public, max-age=60, stale-while-revalidate=120");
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
  expect(KEPT_SETTLED).toBe(
    "public, max-age=86400, stale-while-revalidate=518400, stale-if-error=0",
  );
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
  expect(kept.headers.get("cache-control")).toBe("public, max-age=300, stale-while-revalidate=600");
});

test("a game detail page or prefetch never holds back a newly available chart", () => {
  for (const path of [
    "/nfl/games/2026_14_ATL_CLE?season=2025",
    "/nfl/games/401234567",
    "/college/games/123/?season=2021",
  ]) {
    const request = new Request(get(path), {
      headers: { "X-VoidPages": "true", Purpose: "prefetch" },
    });
    const answerNow = withEdgeCache(request, answer(200));
    expect(answerNow.headers.get("cache-control")).toBe("no-store");
    expect(answerNow.headers.has(EDGE_HEADER)).toBe(false);
  }
  const march = new Date("2027-03-15");
  expect(edgeLifetime(get("/nfl/games?season=2026"), march)).toBe(KEPT_SETTLED);
  expect(edgeLifetime(get("/college/games?season=2026"), march)).toBe(KEPT);
  expect(edgeLifetime(get("/college/recruiting?season=2024"), march)).toBe(KEPT);
});

test("an old data read shortens the edge lifetime and a stale or failed read prevents storage", () => {
  const now = new Date("2026-12-31");
  const data = { refreshAt: now.getTime() + 15_900, expires: now.getTime() + 615_900 };
  const request = get("/nfl/teams?season=2024");
  expect(withEdgeCache(request, answer(200), now, data).headers.get("cache-control")).toBe(
    "public, max-age=15",
  );
  expect(withEdgeCache(request, answer(200), now, data).headers.get(EDGE_HEADER)).toBe(
    "public, max-age=15, stale-while-revalidate=600, stale-if-error=0",
  );
  for (const refreshAt of [0, now.getTime()]) {
    const live = withEdgeCache(request, answer(200), now, { ...data, refreshAt });
    expect(live.headers.get("cache-control")).toBe("no-store");
    expect(live.headers.has(EDGE_HEADER)).toBe(false);
  }
});

test("credentials, errors and cookies never receive an implicit or explicit public lifetime", () => {
  for (const header of ["Cookie", "Authorization", "Cf-Access-Jwt-Assertion"]) {
    const request = new Request(get("/nfl"), { headers: { [header]: "fixture" } });
    const response = withEdgeCache(request, answer(200, { [EDGE_HEADER]: KEPT }));
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.has(EDGE_HEADER)).toBe(false);
  }
  for (const response of [answer(404), answer(503), answer(200, { "set-cookie": "a=b" })]) {
    expect(withEdgeCache(get("/nfl"), response).headers.get("cache-control")).toBe("no-store");
  }
  for (const policy of ["no-cache", "private", "no-store"]) {
    expect(keptAtEdge(get("/nfl"), answer(200, { "cache-control": policy }))).toBe(false);
  }
});

test("a cached redirect and navigation respect Void's request headers", () => {
  const redirect = withEdgeCache(get("/games"), answer(308, { location: "/nfl/games" }));
  expect(redirect.headers.get("cache-control")).toBe(ASK_EACH_TIME);
  expect(redirect.headers.get("vary")).toContain("X-VoidPages-Redirect");
  const request = new Request(get("/nfl"), { headers: { "X-VoidPages": "true" } });
  const nav = withEdgeCache(request, answer(200, { vary: "X-VoidPages, X-VoidPages-Version" }));
  expect(nav.headers.get("vary")).toContain("X-VoidPages-Build");
});

test("Cloudflare clearance alone permits public pages but never a session or a private response", () => {
  const cookie = "cf_clearance=test; __cf_bm=test; _cfuvid=test";
  const visit = (value: string, path = "/nfl") =>
    new Request(get(path), { headers: { cookie: value } });
  expect(keptAtEdge(visit(cookie), answer(200))).toBe(true);
  for (const value of [
    cookie + "; session=private",
    "cf_clearance_backup=test",
    "session=private; " + cookie,
  ])
    expect(withEdgeCache(visit(value), answer(200)).headers.get("cache-control")).toBe("no-store");
  expect(keptAtEdge(visit(cookie), answer(200, { "set-cookie": "session=new" }))).toBe(false);
  expect(keptAtEdge(visit(cookie), answer(200, { "cache-control": "private" }))).toBe(false);
});

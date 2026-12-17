import { expect, test } from "vite-plus/test";
import { declaredBot, footballCrawler } from "../../src/lib/declared-bot";
import { config, proxy } from "../../src/proxy";

const from = (userAgent?: string) =>
  new Request("https://site.example/nfl/players/00-0000001", {
    headers: userAgent === undefined ? {} : { "user-agent": userAgent },
  });

test("crawlers, scripts and automated browsers are declared bots", () => {
  for (const agent of [
    "Mozilla/5.0 (compatible; SemrushBot/7~bl; +http://www.semrush.com/bot.html)",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "curl/8.7.1",
    "python-requests/2.32.0",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/131.0.0.0 Safari/537.36",
  ])
    expect(declaredBot(agent)).toBe(true);
});

test("a browser, and a client that names nothing, are not", () => {
  expect(
    declaredBot(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
    ),
  ).toBe(false);
  expect(declaredBot(null)).toBe(false);
});

test("a handset whose brand contains the word is a browser; a crawler on one is not", () => {
  const handset =
    "Mozilla/5.0 (Linux; Android 13; CUBOT KINGKONG 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
  expect(declaredBot(handset)).toBe(false);
  expect(declaredBot(`${handset} (compatible; SemrushBot/7~bl)`)).toBe(true);
});

test("a declared bot is refused and a browser passes through", async () => {
  const refused = proxy(from("curl/8.7.1"));
  expect(refused?.status).toBe(403);
  expect(refused?.headers.get("cache-control")).toBe("no-store");
  expect(proxy(from("Mozilla/5.0 Safari/605.1.15"))).toBeUndefined();
  expect(proxy(from())).toBeUndefined();
});

test("the mobile Chrome crawl is confined to football detail reads", () => {
  const crawl = (path: string, headers = {}, httpProtocol = "HTTP/1.1", method = "GET") =>
    footballCrawler(
      Object.assign(
        new Request(`https://site.example${path}`, {
          method,
          headers: {
            "user-agent":
              "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
            accept: "*/*",
            ...headers,
          },
        }),
        { cf: { httpProtocol } },
      ),
    );

  const team = "/college/teams/2405?season=2025";
  for (const path of [team, "/college/games/401858263", "/nfl/players/00-0039289"])
    expect(crawl(path)).toBe(true);
  for (const path of ["/api/nfl/players/00-0039289", "/nfl/teams", "/robots.txt", "/"])
    expect(crawl(path)).toBe(false);
  for (const headers of [
    { accept: "text/html" },
    { "accept-language": "en" },
    { "sec-fetch-mode": "navigate" },
    { rsc: "1" },
    { "user-agent": "Mozilla/5.0 Safari/605.1.15" },
  ])
    expect(crawl(team, headers)).toBe(false);
  expect(crawl(team, {}, "HTTP/2")).toBe(false);
  expect(crawl(team, {}, "HTTP/1.1", "POST")).toBe(false);
});

test("robots.txt and static files are outside the check", () => {
  const [pattern] = config.matcher;
  const matches = (path: string) => new RegExp(`^${pattern}$`).test(path);
  expect(matches("/robots.txt")).toBe(false);
  expect(matches("/_next/static/chunks/a.js")).toBe(false);
  expect(matches("/")).toBe(true);
  expect(matches("/nfl/players/00-0000001")).toBe(true);
  expect(matches("/api/nfl")).toBe(true);
  expect(matches("/robots.txt.bak")).toBe(true);
});

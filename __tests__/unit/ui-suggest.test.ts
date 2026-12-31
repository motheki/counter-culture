import { afterEach, describe, expect, test } from "vite-plus/test";
import {
  fetchSuggestions,
  isSuggestion,
  searchPageHref,
  suggestUrl,
  type Suggestion,
} from "../../src/components/search/suggest";

const suggestion: Suggestion = {
  league: "nfl",
  kind: "player",
  id: "00-0019596",
  name: "Tom Brady",
  detail: "QB · Tampa Bay Buccaneers · 2000–2022",
  image: null,
  href: "/nfl/players/00-0019596",
};
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
const respond = (body: unknown, status = 200) => {
  const calls: string[] = [];
  globalThis.fetch = (async (input: string) => {
    calls.push(String(input));
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return calls;
};

describe("typeahead contract (frontend)", () => {
  test("requests follow the shared contract with bounded parameters", () => {
    const url = new URL(suggestUrl("  Tom Brady ", "all", 50), "https://example.com");
    expect(url.pathname).toBe("/api/search/suggest");
    expect(url.searchParams.get("q")).toBe("Tom Brady");
    expect(url.searchParams.get("league")).toBe("all");
    expect(url.searchParams.get("limit")).toBe("12");
    expect(
      new URL(suggestUrl("ab", "college", 0), "https://x.test").searchParams.get("limit"),
    ).toBe("1");
  });

  test("fewer than two characters never reach the network", async () => {
    const calls = respond({ query: "t", suggestions: [suggestion] });
    expect(await fetchSuggestions(" t ", "all")).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  test("valid suggestions pass; external or malformed links are dropped", async () => {
    respond({
      query: "tom",
      suggestions: [
        suggestion,
        { ...suggestion, id: "2", href: "https://evil.example/x" },
        { ...suggestion, id: "3", href: "//evil.example" },
        { ...suggestion, id: "4", league: "mlb" },
        { ...suggestion, id: "5", image: 7 },
      ],
    });
    expect(await fetchSuggestions("tom", "all")).toEqual([suggestion]);
    const college = {
      ...suggestion,
      id: "1",
      kind: "team",
      league: "college",
      href: "/college/teams/1",
    };
    expect(isSuggestion(college)).toBe(true);
    expect(isSuggestion({ ...suggestion, href: college.href })).toBe(false);
    expect(isSuggestion({ ...suggestion, href: "/nfl/players/../teams/1" })).toBe(false);
    expect(isSuggestion({ ...suggestion, href: "/sources" })).toBe(false);
    respond({ query: "tom", suggestions: [college, suggestion] });
    expect(await fetchSuggestions("tom", "nfl")).toEqual([suggestion]);
    expect(await fetchSuggestions("tom", "all", { limit: 1 })).toEqual([college]);
  });

  test("untyped payloads must carry a bounded query and an array of suggestions", async () => {
    for (const body of [
      null,
      [],
      { query: {}, suggestions: [suggestion] },
      { query: "t", suggestions: {} },
    ]) {
      respond(body);
      expect(await fetchSuggestions("tom", "all")).toEqual([]);
    }
  });

  test("a missing endpoint, an error status or bad JSON reads as no suggestions", async () => {
    respond("Not found", 404);
    expect(await fetchSuggestions("tom", "nfl")).toEqual([]);
    respond({ message: "bad" }, 400);
    expect(await fetchSuggestions("tom", "nfl")).toEqual([]);
    respond("<html>", 200);
    expect(await fetchSuggestions("tom", "nfl")).toEqual([]);
    globalThis.fetch = (async () => {
      throw new TypeError("offline");
    }) as unknown as typeof fetch;
    expect(await fetchSuggestions("tom", "nfl")).toEqual([]);
  });

  test("an aborted request rejects so stale results are discarded", async () => {
    const controller = new AbortController();
    globalThis.fetch = ((_: string, init: RequestInit) =>
      new Promise((_resolve, reject) =>
        init.signal?.addEventListener("abort", () => reject(new DOMException("x", "AbortError"))),
      )) as unknown as typeof fetch;
    const pending = fetchSuggestions("tom", "nfl", {
      signal: controller.signal,
    });
    controller.abort();
    await expect(pending).rejects.toThrow();
  });

  test("Enter without a highlighted suggestion goes to the league's full search", () => {
    expect(searchPageHref(" brady ", "nfl")).toBe("/nfl/players?q=brady");
    expect(searchPageHref("alabama", "college")).toBe("/college/players?q=alabama");
    // The All scope keeps both leagues instead of narrowing to NFL.
    expect(searchPageHref("smith", "all")).toBe("/search?q=smith");
  });
});

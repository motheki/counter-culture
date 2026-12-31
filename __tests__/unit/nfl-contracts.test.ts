import { describe, expect, expectTypeOf, test } from "vite-plus/test";
import { isPlayerSearchResult } from "../../src/lib/nfl-contracts";
import { publicSources } from "../../src/lib/nflread";

test("public payloads strip nested source details and preserve unrelated data", () => {
  const sources = [
    { name: "ESPN scores", url: "https://example.org/scores" },
    { name: "ESPN roster", url: "https://example.org/roster" },
    { name: "NFL.com", url: "https://example.org/profile" },
  ];
  const stats = [{ yards: 0 }, { yards: null }];
  const mixed = [null, 0, { stats }, { profile: { sources } }] as const;
  const result = publicSources({ mixed, stats, sources: null });
  expectTypeOf(result.mixed[3].profile.sources).toEqualTypeOf<
    { name: "ESPN" | "NFL.com" | "nflverse" }[]
  >();
  expectTypeOf(result.stats).toEqualTypeOf<typeof stats>();
  expect(result.mixed[3].profile.sources).toEqual([{ name: "ESPN" }, { name: "NFL.com" }]);
  expect(result.mixed.slice(0, 3)).toEqual(mixed.slice(0, 3));
  expect(result.sources).toBeNull();
  expect(result.stats).toBe(stats);
  expect(result.mixed[2]).toBe(mixed[2]);
  expect(mixed[3].profile.sources[0].url).toBe("https://example.org/scores");
  expect(publicSources(null)).toBeNull();
});

const player = {
  id: "roster-0123456789abcdef0123",
  name: "Historical player",
  position: "G",
  season: 1920,
  team: "historical-P-P",
  height: null,
  college: null,
  headshot: null,
  status: null,
  jersey: null,
  weight: null,
  games: null,
  passingYards: null,
  passingTds: null,
  interceptions: null,
  rushingYards: null,
  rushingTds: null,
  receivingYards: null,
  receivingTds: null,
  receptions: null,
  targets: null,
  fantasyPoints: null,
  rating: null,
};
const response = { players: [player], total: 1, hasMore: false };
describe("search response boundary", () => {
  test("accepts explicit unknown history and valid optional position summaries", () => {
    expect(isPlayerSearchResult(response)).toBe(true);
    expect(
      isPlayerSearchResult({
        ...response,
        players: [
          {
            ...player,
            summaryMetrics: [
              {
                category: "snaps",
                key: "offenseSnaps",
                label: "Offensive snaps",
                value: 0,
                displayValue: "0",
              },
            ],
          },
        ],
      }),
    ).toBe(true);
  });
  test("rejects malformed rows and summaries before rendering", () => {
    for (const row of [
      null,
      {},
      { ...player, name: {} },
      { ...player, games: NaN },
      { ...player, summaryMetrics: "invalid" },
      { ...player, summaryMetrics: [null] },
      {
        ...player,
        summaryMetrics: [
          {
            category: "snaps",
            key: "offenseSnaps",
            label: "Snaps",
            value: Infinity,
            displayValue: null,
          },
        ],
      },
    ]) {
      expect(isPlayerSearchResult({ ...response, players: [row] })).toBe(false);
    }
    expect(isPlayerSearchResult({ ...response, total: -1 })).toBe(false);
    expect(
      isPlayerSearchResult({
        ...response,
        players: Array(101).fill(player),
        total: 101,
      }),
    ).toBe(false);
  });
});

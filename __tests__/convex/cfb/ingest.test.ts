import { expect, test } from "vite-plus/test";
import { sourceRecord } from "../../../convex/sdv/client";
import { freshFinals, scoreDigests, SEASON_ASSETS, sourceOf } from "../../../convex/cfb/ingest";
import type { FinalScore } from "../../../convex/cfb/scoreboard";
import { MODEL_VERSION } from "../../../convex/cfb/model";

const record = (files = SEASON_ASSETS) => {
  const made = sourceRecord();
  for (let i = files - 1; i >= 0; i--)
    made.assets.set(`https://github.com/o/r/releases/download/t/${i}.parquet`, `"etag-${i}"`);
  made.otherHosts.add("cdn.espn.com");
  return made;
};

test("a complete acquisition yields a comparable source in a stable order", () => {
  const source = sourceOf(record(), null)!;
  expect(source.model).toBe(MODEL_VERSION);
  expect(source.assets.map((asset) => asset.url.at(-9))).toEqual(["0", "1", "2", "3", "4", "5"]);
  expect(source.poll).toMatch(/^[a-f0-9]{64}$/);
  // The poll has no validator: its content is part of the source.
  const ranked = sourceOf(record(), {
    name: "AP Top 25",
    label: "Week 2",
    final: false,
    ranks: [],
  });
  expect(ranked!.poll).not.toBe(source.poll);
  expect(sourceOf(record(), null)).toEqual(source);
});

test("an acquisition that cannot be compared later yields no source", () => {
  // A file is missing, so a change to it would go unseen.
  expect(sourceOf(record(SEASON_ASSETS - 1), null)).toBeNull();
  const weak = record();
  weak.assets.set([...weak.assets.keys()][0], null);
  expect(sourceOf(weak, null)).toBeNull();
  // It read a source the check does not read again.
  const other = record();
  other.otherHosts.add("site.api.espn.com");
  expect(sourceOf(other, null)).toBeNull();
  // A recent game is still waiting for its box score file: whether or not its
  // summary answered, tomorrow's check must download and ask again.
  expect(sourceOf(record(), null, 1)).toBeNull();
  expect(sourceOf(record(), null, 0)).not.toBeNull();
});

test("a scores check takes the finals the season was not given, and only those", () => {
  const final: FinalScore = {
    gameId: "401",
    homeId: "61",
    awayId: "59",
    homePoints: 31,
    awayPoints: 17,
  };
  const night = new Map([
    ["20261212", [final]],
    ["20261211", []],
  ]);
  const seen = scoreDigests(night);
  expect(seen.map((entry) => entry.day)).toEqual(["20261212", "20261211"]);
  expect(seen[0].digest).toMatch(/^[a-f0-9]{64}$/);
  expect(freshFinals(night, seen)).toEqual([]);
  // Nothing was ever recorded: the first final is new, an empty night is not.
  expect(freshFinals(night, [])).toEqual([final]);
  expect(freshFinals(new Map([["20261213", []]]), [])).toEqual([]);
  // Another game ended, or a score was corrected: the day is given again.
  const second = { ...final, gameId: "402" };
  const later = new Map(night).set("20261212", [final, second]);
  expect(freshFinals(later, seen)).toEqual([final, second]);
  const corrected = { ...final, awayPoints: 20 };
  expect(freshFinals(new Map(night).set("20261212", [corrected]), seen)).toEqual([corrected]);
  // A day that left the recorded window with results it already published.
  expect(freshFinals(night, seen.slice(0, 1))).toEqual([]);
  expect(freshFinals(night, seen.slice(1))).toEqual([final]);
  // Only the days that differ: yesterday's results are not sent again.
  const friday = { ...final, gameId: "390" };
  const weekend = new Map([
    ["20261212", [final, second]],
    ["20261211", [friday]],
  ]);
  const known = scoreDigests(new Map(weekend).set("20261212", [final]));
  expect(freshFinals(weekend, known)).toEqual([final, second]);
  // A game between the subdivisions is listed under both: it is one result.
  expect(freshFinals(new Map([["20261212", [final, final]]]), [])).toEqual([final]);
});

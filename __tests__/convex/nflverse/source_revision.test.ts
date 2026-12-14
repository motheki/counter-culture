import { expect, test } from "vite-plus/test";
import { fetchMock } from "../fetch-mock";
import { probeSeason, rangeSource, seasonAssets } from "../../../convex/nflverse/source";
import * as c from "../../../convex/compact";
import {
  SOURCE_BASE,
  SOURCE_ASSET_BYTES,
  SOURCE_VERSION,
  sourceUrls,
  sameSource,
  type SourceRevision,
} from "../../../convex/nflverse/source_revision";
const retention = { currentSeason: 2026, completedSeasons: 2 };
function revision(season = 2026): SourceRevision {
  return {
    season,
    retention,
    version: SOURCE_VERSION,
    projectionVersion: c.PROJECTION_VERSION,
    assets: sourceUrls(season, c.retainPlays(season, retention)).map((url) => ({
      url,
      resource: url,
      etag: '"v1"',
      size: 100,
    })),
  };
}
const cdn = "https://release-assets.githubusercontent.com/file?signature=ephemeral";
test.each([1920, 1999, 2023, 2026])(
  "revision selection matches acquisition and retention for %s",
  (year) => {
    expect(revision(year).assets.map((a) => a.url)).toEqual(
      seasonAssets(year, c.retainPlays(year, retention)).map(
        (a) => `${SOURCE_BASE}${a.path}.parquet`,
      ),
    );
  },
);
test("cross-run strong conditional HEADs never download or persist signed redirect URLs", async () => {
  const old = revision();
  old.assets = old.assets.map((a) => ({ ...a, resource: cdn.split("?")[0] }));
  const fetcher = fetchMock().mockImplementation(async (url, init) => {
    expect(init).toMatchObject({
      method: "HEAD",
      credentials: "omit",
      redirect: "manual",
      cache: "no-store",
    });
    const headers = new Headers(init?.headers);
    expect(headers.get("authorization")).toBeNull();
    expect(headers.get("range")).toBeNull();
    if (String(url).startsWith(SOURCE_BASE)) {
      expect(headers.get("if-none-match")).toBeNull();
      return new Response(null, { status: 302, headers: { location: cdn } });
    }
    expect(url).toBe(cdn);
    expect(headers.get("if-none-match")).toBe('"v1"');
    return new Response(null, { status: 304, headers: { etag: '"v1"' } });
  });
  expect(await probeSeason(2026, retention, old, fetcher)).toEqual({
    revision: old,
    unchanged: true,
  });
  expect(fetcher).toHaveBeenCalledTimes(14);
});
test("a single changed validator or size changes the vector; global assets are checked too", async () => {
  const old = revision();
  for (const change of ["etag", "size"]) {
    const fetcher = fetchMock().mockImplementation(
      async (url) =>
        new Response(null, {
          headers: {
            etag: change === "etag" && String(url).includes("players/players") ? '"v2"' : '"v1"',
            "content-length":
              change === "size" && String(url).includes("schedules/games") ? "101" : "100",
          },
        }),
    );
    const result = await probeSeason(2026, retention, old, fetcher);
    expect(result.unchanged).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(7);
  }
});
test.each([
  ["missing", null, "100", 200],
  ["weak", 'W/"v1"', "100", 200],
  ["unquoted", "v1", "100", 200],
  ["oversize", '"v1"', String(SOURCE_ASSET_BYTES + 1), 200],
  ["absent size", '"v1"', null, 200],
  ["small", '"v1"', "11", 200],
  ["not found", '"v1"', "100", 404],
  ["rate limited", '"v1"', "100", 429],
  ["unsupported HEAD", '"v1"', "100", 405],
  ["redirect 304", '"v1"', null, 304],
] as const)("%s fails closed, with no GET fallback", async (_, etag, size, status) => {
  const fetcher = fetchMock().mockResolvedValue(
    new Response(null, {
      status,
      headers: {
        ...(etag ? { etag } : {}),
        ...(size ? { "content-length": size } : {}),
      },
    }),
  );
  await expect(probeSeason(2026, retention, revision(), fetcher)).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0][1]?.method).toBe("HEAD");
});
test.each([null, '"v2"'])("304 must confirm the same strong asset validator (%s)", async (etag) => {
  const fetcher = fetchMock()
    .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: cdn } }))
    .mockResolvedValueOnce(new Response(null, { status: 304, headers: etag ? { etag } : {} }));
  await expect(probeSeason(2026, retention, revision(), fetcher)).rejects.toThrow();
});
test("redirect checks run before any disallowed request", async () => {
  const fetcher = fetchMock().mockResolvedValue(
    new Response(null, {
      status: 302,
      headers: { location: "https://example.org/private" },
    }),
  );
  await expect(probeSeason(2026, retention, revision(), fetcher)).rejects.toThrow(
    "UNEXPECTED_SOURCE_URL",
  );
  expect(fetcher).toHaveBeenCalledTimes(1);
});
test("abort stops the probe before any request", async () => {
  const controller = new AbortController();
  controller.abort();
  const fetcher = fetchMock();
  await expect(
    probeSeason(2026, retention, revision(), fetcher, controller.signal),
  ).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});
test("version and retention differences invalidate identical source bytes", async () => {
  for (const old of [
    { ...revision(), version: SOURCE_VERSION - 1 },
    { ...revision(), projectionVersion: c.PROJECTION_VERSION - 1 },
    { ...revision(), retention: { ...retention, completedSeasons: 1 } },
  ]) {
    const fetcher = fetchMock().mockResolvedValue(
      new Response(null, {
        headers: { etag: '"v1"', "content-length": "100" },
      }),
    );
    expect((await probeSeason(2026, retention, old, fetcher)).unchanged).toBe(false);
    expect(sameSource(old, revision())).toBe(false);
  }
});
test.each([200, 206, 412])(
  "pinned first read rejects replacement before decoding (%s)",
  async (status) => {
    const asset = revision().assets[0];
    const fetcher = fetchMock().mockResolvedValue(
      new Response(new Uint8Array(4), {
        status,
        headers: {
          etag: '"v2"',
          "content-range": "bytes 0-3/100",
          "content-length": "100",
        },
      }),
    );
    await expect(rangeSource(asset.url, fetcher, asset)).rejects.toThrow("SOURCE_REVISION_CHANGED");
    expect(new Headers(fetcher.mock.calls[0][1]?.headers).get("if-match")).toBe(asset.etag);
  },
);
test("a replacement CDN resource cannot reuse another resource's validator", async () => {
  const old = revision();
  old.assets = old.assets.map((a) => ({
    ...a,
    resource: "https://release-assets.githubusercontent.com/old-file",
  }));
  const fetcher = fetchMock().mockImplementation(async (address, init) => {
    if (String(address).startsWith(SOURCE_BASE))
      return new Response(null, { status: 302, headers: { location: cdn } });
    expect(new Headers(init?.headers).get("if-none-match")).toBeNull();
    return new Response(null, {
      headers: { etag: '"v1"', "content-length": "100" },
    });
  });
  const result = await probeSeason(2026, retention, old, fetcher);
  expect(result.unchanged).toBe(false);
  expect(result.revision.assets[0].resource).toBe(cdn.split("?")[0]);
  const rangeFetcher = fetchMock()
    .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: cdn } }))
    .mockResolvedValueOnce(
      new Response(new Uint8Array(4), {
        status: 206,
        headers: { etag: '"v1"', "content-range": "bytes 0-3/100" },
      }),
    );
  await expect(rangeSource(old.assets[0].url, rangeFetcher, old.assets[0])).rejects.toThrow(
    "SOURCE_REVISION_CHANGED",
  );
});
test("pinned whole-file fallback verifies content size and validator", async () => {
  const asset = revision().assets[0];
  const fetcher = fetchMock().mockResolvedValue(
    new Response(new Uint8Array(100), {
      headers: { etag: asset.etag, "content-length": "100" },
    }),
  );
  expect((await rangeSource(asset.url, fetcher, asset)).byteLength).toBe(100);
});

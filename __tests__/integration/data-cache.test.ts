import { afterAll, afterEach, expect, test, vi } from "vite-plus/test";
import { createTestEnv } from "void/testing";
import { cached, cachedBySettled } from "../../src/lib/football/data-cache";
import { invalidateTag, pageRead } from "../../src/lib/football/memory-cache";

const app = await createTestEnv();
afterAll(() => app.dispose());
afterEach(() => vi.useRealTimers());

test("requests share completed reads by name and arguments until their tag is invalidated", async () => {
  const read = vi.fn(async (year: number) => ({ year }));
  const team = cached(
    "team",
    (year: number) => ({
      life: { revalidate: 300 },
      tags: ["team", "season:" + year],
    }),
    read,
  );
  await app.run(async () => {
    await Promise.all([team(2024), team(2024), team(2025)]);
  });
  await app.run(() => team(2024));
  expect(read).toHaveBeenCalledTimes(2);
  invalidateTag("season:2024");
  await app.run(async () => {
    await team(2024);
    await team(2025);
  });
  expect(read.mock.calls).toEqual([[2024], [2025], [2024]]);
});

test("a newly finished game advances from its short lifetime to the settled lifetime", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const read = vi.fn(async () => ({ final: true })).mockResolvedValueOnce({ final: false });
  const game = cachedBySettled(
    "game",
    () => ["game"],
    { settled: { revalidate: 86400 }, open: { revalidate: 300 } },
    (result) => result.final,
    read,
  );
  expect((await app.run(game)).final).toBe(false);
  vi.setSystemTime(Date.now() + 300_000);
  expect((await app.run(game)).final).toBe(true);
  vi.setSystemTime(Date.now() + 300_000);
  expect((await app.run(game)).final).toBe(true);
  expect(read).toHaveBeenCalledTimes(2);
});

test("a failure or an invalidation during a read leaves nothing to reuse", async () => {
  const read = vi
    .fn(async () => "current")
    .mockRejectedValueOnce(new Error("missing"))
    .mockImplementationOnce(async () => {
      invalidateTag("player");
      return "old";
    });
  const player = cached("player", () => ({ life: { revalidate: 300 }, tags: ["player"] }), read);
  await expect(app.run(player)).rejects.toThrow("missing");
  expect(await app.run(player)).toBe("old");
  expect(await app.run(player)).toBe("current");
});

test("page reads survive a failed refresh until hard expiry, while APIs wait for fresh data", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const read = vi
    .fn(async () => "first")
    .mockResolvedValueOnce("first")
    .mockRejectedValue(new Error("outage"));
  const get = cached(
    "scores",
    () => ({ life: { revalidate: 300, expire: 900 }, tags: ["week"] }),
    read,
  );
  const page = () =>
    app.run(() => {
      pageRead.set(true);
      return get();
    });
  expect(await page()).toBe("first");
  vi.setSystemTime(Date.now() + 300_000);
  expect(await page()).toBe("first");
  expect(read).toHaveBeenCalledTimes(2);
  await expect(app.run(get)).rejects.toThrow("outage");
  vi.setSystemTime(Date.now() + 600_000);
  await expect(page()).rejects.toThrow("outage");
});

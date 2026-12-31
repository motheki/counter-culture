import { requestLocal, waitUntil } from "void/handler";
import { FOOTBALL_TAG } from "./cache-policy";
import { lookup, publicCache, publish, type Shared, type Stored } from "./public-cache";

// A Worker cannot await another request's I/O. Share promises only within one
// request. Keep completed JSON in insertion order, moving hits to the back.
const pending = requestLocal(() => new Map<string, Promise<unknown>>());
export const pageRead = requestLocal(() => false);
export const pageLifetime = requestLocal(() => ({ refreshAt: Infinity, expires: Infinity }));
const budget = 32 * 1024 * 1024;
type Entry = {
  json: string;
  readAt: number;
  refreshAt: number;
  expires: number;
  checkAt?: number;
  refreshing?: boolean;
  tags: string[];
  bytes: number;
};
const entries = new Map<string, Entry>();
let bytes = 0;
let generation = 0;

function remove(key: string) {
  const entry = entries.get(key);
  if (entry) bytes -= entry.bytes;
  entries.delete(key);
}

export function invalidateTag(tag: string) {
  // A read already in progress must not repopulate an invalidated entry.
  generation++;
  for (const [key, entry] of entries) if (entry.tags.includes(tag)) remove(key);
}

export async function remember<R>(
  name: string,
  args: unknown[],
  read: () => Promise<R>,
  policy: (result: R) => { revalidate: number; expire?: number; tags: string[] },
  shared?: Shared<R>,
): Promise<R> {
  const key = JSON.stringify([name, args]);
  let hit = entries.get(key);
  const now = Date.now();
  const start = generation;
  const store = shared && publicCache.get();
  function limitPage(refreshAt: number, expires = refreshAt) {
    // A fallback or stale read must not become a freshly cached page.
    if (!pageRead.get() || name === "football:today") return;
    const page = pageLifetime.get();
    page.refreshAt = Math.min(page.refreshAt, refreshAt);
    page.expires = Math.min(page.expires, expires);
  }
  function usable(hit: Entry, at: number) {
    return hit.expires > at && (hit.refreshAt > at || pageRead.get());
  }
  function serve(hit: Entry, refresh: () => Promise<R>) {
    entries.delete(key);
    entries.set(key, hit);
    // Page loads may use the last successful value while one request refreshes
    // it. API calls always wait for fresh data. A failure never extends expiry.
    if (hit.refreshAt <= Date.now() && !hit.refreshing) {
      hit.refreshing = true;
      waitUntil(
        refresh()
          .catch(() => undefined)
          .finally(() => {
            hit.refreshing = false;
          }),
      );
    }
    limitPage(hit.refreshAt, hit.expires);
    return JSON.parse(hit.json) as R;
  }
  if (hit && usable(hit, now) && (hit.checkAt ?? Infinity) > now) return serve(hit, load);
  const reads = pending.get();
  const existing = reads.get(key);
  if (existing) return existing as Promise<R>;
  const loading = load();
  reads.set(key, loading);
  try {
    return await loading;
  } catch (error) {
    limitPage(0);
    throw error;
  } finally {
    reads.delete(key);
  }

  async function load() {
    const checked = shared && store ? await lookup(store, shared) : undefined;
    const stored = checked?.stored;
    // Retire a known-invalid copy before trying the origin, even if that
    // read fails and the next request cannot reach KV.
    if (hit && checked && hit.readAt <= checked.invalidatedAt && entries.get(key) === hit) {
      remove(key);
      hit = undefined;
    }
    // KV expiry or a failed write is not an invalidation. Keep the original
    // local deadlines and refresh stale page data in the background.
    if (
      hit?.checkAt !== undefined &&
      hit.checkAt <= now &&
      usable(hit, Date.now()) &&
      hit.readAt >= (stored?.readAt ?? 0) &&
      entries.get(key) === hit &&
      start === generation
    ) {
      hit.checkAt = Date.now() + 60_000;
      return serve(hit, () => fill(stored));
    }
    return fill(stored);
  }
  async function fill(stored: Stored<R> | null | undefined) {
    const readAt = stored?.readAt ?? Date.now();
    const result = stored ? stored.value : await read();
    if (start !== generation || entries.get(key) !== hit) {
      limitPage(0);
      return result;
    }
    const { revalidate, expire = revalidate, tags } = policy(result);
    const json = JSON.stringify(result);
    const size = 2 * (key.length + json.length + tags.join("").length) + 256;
    const refreshAt = readAt + revalidate * 1000;
    const expires = readAt + expire * 1000;
    limitPage(refreshAt, expires);
    if (stored === null && shared && store && size <= 512 * 1024 && shared.accepts(result))
      publish(store, shared, { readAt, value: result });
    remove(key);
    if (size <= budget) {
      while (bytes + size > budget) remove(entries.keys().next().value!);
      entries.set(key, {
        json,
        readAt,
        refreshAt,
        // Recheck shared invalidation markers even in a long-lived isolate.
        checkAt:
          store && tags.includes(FOOTBALL_TAG)
            ? Math.min(refreshAt, Date.now() + 60_000)
            : undefined,
        expires,
        tags,
        bytes: size,
      });
      bytes += size;
    }
    return result;
  }
}

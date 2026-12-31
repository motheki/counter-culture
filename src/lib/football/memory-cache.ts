import { requestLocal, waitUntil } from "void/handler";

// A Worker cannot await another request's I/O. Share promises only within one
// request. Keep completed JSON in insertion order, moving hits to the back.
const pending = requestLocal(() => new Map<string, Promise<unknown>>());
export const pageRead = requestLocal(() => false);
const budget = 32 * 1024 * 1024;
type Entry = {
  json: string;
  refreshAt: number;
  expires: number;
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
): Promise<R> {
  const key = JSON.stringify([name, args]);
  const hit = entries.get(key);
  const now = Date.now();
  if (hit && hit.expires > now && (hit.refreshAt > now || pageRead.get())) {
    entries.delete(key);
    entries.set(key, hit);
    // Page loads may use the last successful value while one request refreshes
    // it. API calls always wait for fresh data. A failure never extends expiry.
    if (hit.refreshAt <= now && !hit.refreshing) {
      hit.refreshing = true;
      waitUntil(
        load()
          .catch(() => undefined)
          .finally(() => {
            hit.refreshing = false;
          }),
      );
    }
    return JSON.parse(hit.json) as R;
  }
  const reads = pending.get();
  const existing = reads.get(key);
  if (existing) return existing as Promise<R>;
  const loading = load();
  reads.set(key, loading);
  try {
    return await loading;
  } finally {
    reads.delete(key);
  }

  async function load() {
    const start = generation;
    const result = await read();
    if (start !== generation || entries.get(key) !== hit) return result;
    const { revalidate, expire = revalidate, tags } = policy(result);
    const json = JSON.stringify(result);
    const size = 2 * (key.length + json.length + tags.join("").length) + 256;
    remove(key);
    if (size <= budget) {
      while (bytes + size > budget) remove(entries.keys().next().value!);
      const time = Date.now();
      entries.set(key, {
        json,
        refreshAt: time + revalidate * 1000,
        expires: time + expire * 1000,
        tags,
        bytes: size,
      });
      bytes += size;
    }
    return result;
  }
}

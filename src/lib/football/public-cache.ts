import type { KVNamespace } from "void/cloudflare";
import { requestLocal, waitUntil } from "void/handler";
import { createKV, type KVMap } from "void/kv";
import { FOOTBALL_TAG, HISTORICAL_CACHE } from "./cache-policy";

// Share the homepage, the current player directory and two daily aggregates
// per finished season in each league. Cold locations may race to fill a key.
// Never derive keys from URLs, free text, cursors or individual entity IDs.
// Bump the prefix for an incompatible change to a stored DTO.
type PublicKey =
  | "nfl:snapshot"
  | "cfb:snapshot"
  | `nfl:players:${number}`
  | `nfl:teams:${number}`
  | `nfl:directory:${number}`
  | `cfb:leaders:${number}`
  | `cfb:weeks:${number}`;

export type PublicRead<R> = { key: PublicKey; accepts: (value: R) => boolean };
export function shareSnapshot(key: "nfl:snapshot" | "cfb:snapshot") {
  return () => ({
    key,
    accepts: (value: { season: number; games: unknown[]; leaders: unknown[] }) =>
      Number.isInteger(value.season) &&
      Array.isArray(value.games) &&
      value.games.length > 0 &&
      Array.isArray(value.leaders),
  });
}

export function publicStore(binding: KVNamespace) {
  return createKV(binding).map<unknown>("football:v1");
}
export const publicCache = requestLocal<KVMap<unknown> | undefined>(() => undefined);

const marker = (tag: string) => `invalidated:${tag}`;

/** Invalidate even a write still in flight elsewhere. Markers outlive every
 * stored value. KV is eventually consistent across Cloudflare locations. */
export async function invalidatePublic(binding: KVNamespace, tags: string[]) {
  const store = publicStore(binding);
  const now = Date.now();
  await Promise.all(
    tags.map((tag) => store.put(marker(tag), now, { ttl: HISTORICAL_CACHE.revalidate + 60 })),
  );
}

export type Stored<R> = { readAt: number; value: R };
export type Shared<R> = PublicRead<R> & { tags: string[]; revalidate: number };

/** A miss can be filled, a failed lookup cannot. Never renew a value on hit. */
export async function lookup<R>(store: KVMap<unknown>, read: Shared<R>) {
  try {
    const markers = read.tags.includes(FOOTBALL_TAG) ? read.tags.map(marker) : [];
    const values = await store.get([read.key, ...markers]);
    const invalidatedAt = Math.max(0, ...markers.map((key) => Number(values.get(key) ?? 0)));
    const stored = values.get(read.key) as Stored<R> | null;
    const now = Date.now();
    if (
      stored &&
      Number.isSafeInteger(stored.readAt) &&
      stored.readAt <= now &&
      now - stored.readAt < read.revalidate * 1000 &&
      stored.readAt > invalidatedAt &&
      stored.value != null &&
      read.accepts(stored.value)
    )
      return { stored, invalidatedAt };
    return { stored: null, invalidatedAt };
  } catch {
    return undefined;
  }
}

export function publish<R>(store: KVMap<unknown>, read: Shared<R>, stored: Stored<R>) {
  waitUntil(store.put(read.key, stored, { ttl: read.revalidate }).catch(() => undefined));
}

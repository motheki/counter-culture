import { remember } from "./memory-cache";
import type { PublicRead } from "./public-cache";

type CacheLife = { revalidate: number; expire?: number };
type Entry = { life: CacheLife; tags: string[] };

/** Store successful JSON reads by name and normalized arguments. */
export function cached<A extends unknown[], R>(
  name: string,
  entry: (...args: NoInfer<A>) => Entry,
  read: (...args: A) => Promise<R>,
  share?: (...args: NoInfer<A>) => PublicRead<NoInfer<R>> | undefined,
) {
  return (...args: A) => {
    const { life, tags } = entry(...args);
    const shared = share?.(...args);
    return remember(
      name,
      args,
      () => read(...args),
      () => ({ revalidate: life.revalidate, expire: life.expire, tags }),
      shared && { ...shared, tags, revalidate: life.revalidate },
    );
  };
}

/** Determine the lifetime after reading, so a newly finished game can stay longer. */
type Lives = { settled: CacheLife; open: CacheLife };
export function cachedBySettled<A extends unknown[], R>(
  name: string,
  tags: (...args: NoInfer<A>) => string[],
  callLives: Lives | ((...args: NoInfer<A>) => Lives),
  settled: (result: NoInfer<R>) => boolean,
  read: (...args: A) => Promise<R>,
) {
  return (...args: A) =>
    remember(
      name,
      args,
      () => read(...args),
      (result) => {
        const lives = typeof callLives === "function" ? callLives(...args) : callLives;
        const life = settled(result) ? lives.settled : lives.open;
        return { revalidate: life.revalidate, expire: life.expire, tags: tags(...args) };
      },
    );
}

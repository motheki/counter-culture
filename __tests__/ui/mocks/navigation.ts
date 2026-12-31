/** Import before any component: a module mock applies only to modules
 * evaluated after it is registered. A test that does not read `push` must use
 * a bare `import "./mocks/navigation"`, since an import whose names are all
 * unused is dropped as type-only. */
import { afterEach, vi } from "vite-plus/test";
import { useLayoutEffect, useState, type ReactNode } from "react";

export const push = vi.fn();
vi.doMock("@void/react", async (original) => ({
  ...(await original<typeof import("@void/react")>()),
  useRouter: () => ({ visit: push }),
}));
afterEach(() => void push.mockReset());

/** A page under the mocked router: rendered from the address's query, and
 * rendered again when a control navigates. A control whose value is a URL
 * parameter changes only this way. Rendered bare, it keeps its old value after
 * `push`, which an agent step reports as a change that didn't take. */
export function Routed({ children }: { children: (query: URLSearchParams) => ReactNode }) {
  const [query, setQuery] = useState(() => new URLSearchParams());
  useLayoutEffect(() => {
    push.mockImplementation((href: string) =>
      setQuery(new URL(href, "http://localhost").searchParams),
    );
  }, []);
  return children(query);
}

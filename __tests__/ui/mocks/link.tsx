/** A plain anchor in place of a Void link, exposing the prefetch setting it was
 * given. Import before any component. */
import { vi } from "vite-plus/test";
import type { ComponentProps } from "react";

type LinkProps = ComponentProps<"a"> & { prefetch?: unknown };

vi.doMock("@void/react", () => ({
  Link: ({ prefetch, ...props }: LinkProps) => <a {...props} data-prefetch={String(prefetch)} />,
}));

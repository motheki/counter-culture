import { Suspense } from "react";
import { IntentLink as Link } from "@/components/intent-link";

import { HeaderNav, HeaderNavView } from "@/components/layout/header-nav";
import { SearchPalette } from "@/components/search/search-palette";

/**
 * Fixed, translucent header. Desktop: brand · league switch · section tabs ·
 * search, in one row. Phone: brand, league switch and search icon, with the
 * league's sections in a scrollable row underneath. It never animates during
 * route transitions.
 */
export function SiteHeader() {
  return (
    <header data-site-header className="site-header surface-glass">
      <a
        href="#main-content"
        className="sr-only z-50 rounded bg-primary p-3 text-primary-foreground focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <div className="site-header-inner">
        <Link href="/" className="brand-link" aria-label="Counter Culture home">
          <img
            className="h-8 w-10 shrink-0"
            src="/brand/counter-culture-mark.svg"
            alt=""
            width={40}
            height={32}
            fetchPriority="high"
          />
          <span className="hidden text-lg font-semibold tracking-tight min-[560px]:inline">
            Counter Culture<span className="text-primary">.</span>
          </span>
        </Link>
        <Suspense fallback={<HeaderNavView pathname={null} season={null} />}>
          <HeaderNav />
        </Suspense>
        <div className="header-search">
          <SearchPalette />
        </div>
      </div>
    </header>
  );
}

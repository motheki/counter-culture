"use client";

import { IntentLink as Link } from "@/components/intent-link";
import { useRouter } from "@void/react";
import { useEffect, useRef } from "react";
import {
  activeLeague,
  activeSection,
  LEAGUES,
  sectionHref,
  type League,
} from "@/components/layout/nav-config";

/**
 * League switch and section tabs. Which league is shown and highlighted comes
 * from CSS (`:has([data-league-root])`), so the prerendered shell is already
 * correct; once the URL is known this adds aria-current and keeps the season
 * when moving between sections of one league.
 */
export function HeaderNavView({
  pathname,
  season,
}: {
  pathname: string | null;
  season: string | null;
}) {
  const league = activeLeague(pathname);
  const section = activeSection(pathname);
  return (
    <>
      <nav aria-label="League" className="league-switch">
        <ul className="flex items-center rounded-lg bg-secondary p-0.5">
          {LEAGUES.map((item) => (
            <li key={item.id}>
              <Link
                href={item.href}
                data-league={item.id}
                aria-current={league?.id === item.id ? "true" : undefined}
                className="league-link"
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {LEAGUES.map((item) => (
        <SectionTabs
          key={item.id}
          league={item}
          active={league?.id === item.id ? section?.id : undefined}
          season={league?.id === item.id ? season : null}
        />
      ))}
    </>
  );
}

function SectionTabs({
  league,
  active,
  season,
}: {
  league: League;
  active?: string;
  season: string | null;
}) {
  const list = useRef<HTMLUListElement>(null);
  // On a phone the row scrolls: bring the current section into view without
  // moving the page.
  useEffect(() => {
    const row = list.current;
    const tab = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!row || !tab || row.scrollWidth <= row.clientWidth) return;
    const start =
      tab.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft;
    const end = start + tab.offsetWidth;
    if (start < row.scrollLeft) row.scrollLeft = start;
    else if (end > row.scrollLeft + row.clientWidth) row.scrollLeft = end - row.clientWidth;
  }, [active]);
  return (
    <nav
      aria-label={`${league.label} sections`}
      data-league-tabs={league.id}
      className="league-tabs"
    >
      <ul ref={list} className="no-scrollbar flex h-full items-stretch gap-1 overflow-x-auto">
        {league.sections.map((section) => (
          <li key={section.id} className="flex shrink-0">
            <Link
              href={sectionHref(section.href, season)}
              aria-current={active === section.id ? "page" : undefined}
              className="section-tab"
            >
              {section.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function HeaderNav() {
  const { url } = useRouter();
  const { pathname } = url;
  const season = url.searchParams.get("season");
  useEffect(() => {
    const header = document.querySelector<HTMLElement>("[data-site-header]");
    if (!header) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      header.toggleAttribute("data-elevated", window.scrollY > 4);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  return <HeaderNavView pathname={pathname} season={season} />;
}

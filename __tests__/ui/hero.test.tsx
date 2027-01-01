import "./mocks/link";
import { renderToStaticMarkup } from "react-dom/server";
import { act, render, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vite-plus/test";
import { stubGlobal } from "./stub-global";
import type { OrbitCards as OrbitCardsApi } from "../../src/components/hero/engine";
import type { OrbitItem } from "../../src/components/hero/deck";
import { HeroStage, StageContext } from "../../src/components/hero/hero-stage";
import { OrbitCards } from "../../src/components/hero/orbit-cards";
import { ORBIT_SEATS } from "../../src/components/hero/orbit";

const player = (league: "nfl" | "college", index: number): OrbitItem => ({
  kind: "player",
  key: `${league}:player:${index}`,
  league,
  href: `/${league}/players/synthetic-${index}`,
  name: `Synthetic ${league} ${index}`,
  image: null,
  detail: "QB · SYN",
  stat: "Passing yards",
  value: String(1000 + index),
});
const chart = (league: "nfl" | "college"): OrbitItem => ({
  kind: "chart",
  key: `${league}:chart`,
  league,
  href: `/${league}/leaders`,
  title: `Sacks ${league}`,
  bars: [
    { name: "One", value: "12", share: 1 },
    { name: "Two", value: "6", share: 0.5 },
  ],
});
const game = (league: "nfl" | "college", index: number): OrbitItem => ({
  kind: "game",
  key: `${league}:game:${index}`,
  league,
  href: `/${league}/games/synthetic-${index}`,
  caption: "Week 14 · Final",
  sides: [
    { name: "Synthetic Away", image: null, rank: 3, score: "17", won: false },
    { name: "Synthetic Home", image: null, rank: null, score: "34", won: true },
  ],
});
const nfl = [
  ...Array.from({ length: 5 }, (_, index) => player("nfl", index)),
  ...Array.from({ length: 3 }, (_, index) => game("nfl", index)),
  chart("nfl"),
];
const college = [chart("college"), player("college", 0)];
const hrefs = (items: OrbitItem[]) => items.map((item) => item.href);

/** The stage attaches the cards and names the opening chapter, as the engine does once it runs. */
function mount(random?: () => number) {
  let api: OrbitCardsApi | null = null;
  const view = render(
    <StageContext value={{ attach: (cards) => void (api = cards) }}>
      <OrbitCards leagues={{ nfl, college }} random={random} />
    </StageContext>,
  );
  const names = () =>
    [...view.container.querySelectorAll("[data-hero-seat]")].map(
      (seat) => seat.querySelector("a")?.getAttribute("href") ?? null,
    );
  const kinds = () =>
    [...view.container.querySelectorAll("[data-hero-seat]")].map(
      (seat) => seat.querySelector("a")?.getAttribute("data-kind") ?? null,
    );
  return { view, names, kinds, api: () => api! };
}

test("the initial HTML includes a decorative football before the renderer loads", () => {
  const html = document.createElement("div");
  html.innerHTML = renderToStaticMarkup(<HeroStage />);
  const drawing = html.querySelector('[data-ball-slot="all"] .hero-ball-flat');
  expect(drawing?.closest('[aria-hidden="true"]')).toBeTruthy();
  expect(html.querySelector("canvas")).toBeNull();
  expect(html.querySelector("button")?.getAttribute("aria-label")).toBe("Pause the animation");
});

test("a browser without WebGL keeps the drawing and skips the renderer", async () => {
  const load = vi.fn(() => ({ createFootball: vi.fn() }));
  vi.doMock("../../src/components/hero/football", load);
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: false }));
  stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        callback([{ isIntersecting: true }]);
      }
      observe() {}
      disconnect() {}
    },
  );
  try {
    const { container } = render(<HeroStage />);
    await waitFor(() => expect(container.querySelector('[data-state="fallback"]')).toBeTruthy());
    expect(getContext).toHaveBeenCalledOnce();
    expect(load).not.toHaveBeenCalled();
    expect(container.querySelector(".hero-ball-flat")).toBeTruthy();
  } finally {
    getContext.mockRestore();
    vi.doUnmock("../../src/components/hero/football");
  }
});

test("the ring is decoration: hidden from assistive technology and out of the tab order", () => {
  const { view, names, api } = mount();
  const ring = view.container.querySelector(".hero-orbit")!;
  expect(ring.getAttribute("aria-hidden")).toBe("true");
  expect(names()).toHaveLength(ORBIT_SEATS.length);
  // Nothing is dealt while rendering: the server and the browser would shuffle differently.
  expect(names()).toEqual(Array(ORBIT_SEATS.length).fill(null));
  act(() => api().chapter("all", true));
  for (const link of ring.querySelectorAll("a")) {
    expect(link.getAttribute("tabindex")).toBe("-1");
    // A seat is dealt a new card every few seconds: none may fetch its page unasked.
    expect(link.getAttribute("data-prefetch")).toBe("false");
  }
  expect(ring.querySelectorAll("a")).toHaveLength(ORBIT_SEATS.length);
});

test("the opening is a shuffled mix of both leagues' cards, no card twice", () => {
  const { names, kinds, api } = mount();
  act(() => api().chapter("all", true));
  const all = hrefs([...nfl, ...college]);
  expect(new Set(names()).size).toBe(ORBIT_SEATS.length);
  for (const href of names()) expect(all).toContain(href!);
  // Players, results and charts take turns round the ring.
  expect(new Set(kinds())).toEqual(new Set(["player", "game", "chart"]));
  kinds().forEach((kind, index) => expect(kind).not.toBe(kinds()[(index + 1) % 6]));
});

test("the shuffle decides the opening", () => {
  const low = mount(() => 0);
  act(() => low.api().chapter("all", true));
  const high = mount(() => 0.999);
  act(() => high.api().chapter("all", true));
  expect(low.names()).not.toEqual(high.names());
});

test("a seat rounding the back of the ring is dealt a card that is not on the ring", () => {
  const { names, api } = mount();
  act(() => api().chapter("all", true));
  for (let turn = 0; turn < 20; turn += 1) {
    const before = names();
    act(() => api().pass(turn % 6));
    const after = names();
    expect(before).not.toContain(after[turn % 6]);
    expect(after.filter((_, seat) => seat !== turn % 6)).toEqual(
      before.filter((_, seat) => seat !== turn % 6),
    );
  }
});

test("a league's chapter deals that league's cards; a deck no larger than the ring stays put", () => {
  const { view, names, api } = mount();
  act(() => api().chapter("nfl", true));
  for (const href of names()) expect(hrefs(nfl)).toContain(href!);
  act(() => api().chapter("college", true));
  expect([...names()].sort()).toEqual(
    ["/college/leaders", "/college/players/synthetic-0", null, null, null, null].sort(),
  );
  const before = names();
  act(() => api().pass(0));
  expect(names()).toEqual(before);
  // A chart draws one bar per row, as wide as its share of the leader.
  const bars = [...view.container.querySelectorAll<HTMLElement>(".hero-bar-fill")];
  expect(bars.map((bar) => bar.style.width)).toEqual(["100%", "50%"]);
});

test("a result card names both teams with their scores, the winner marked", () => {
  const { view, api } = mount();
  act(() => api().chapter("nfl", true));
  const card = view.container.querySelector('[data-kind="game"]')!;
  expect(card.textContent).toContain("Week 14 · Final");
  const sides = [...card.querySelectorAll(".hero-side")];
  expect(sides.map((side) => side.textContent)).toEqual(["3Synthetic Away17", "Synthetic Home34"]);
  expect(sides.map((side) => side.hasAttribute("data-won"))).toEqual([false, true]);
});

test("scrolling to a chapter fades the cards out before the new deck comes in", async () => {
  const { view, names, api } = mount();
  act(() => api().chapter("all", true));
  const opening = names();
  act(() => api().chapter("college", false));
  const ring = view.container.querySelector(".hero-orbit")!;
  expect(ring.hasAttribute("data-leaving")).toBe(true);
  expect(names()).toEqual(opening);
  await act(() => new Promise((resolve) => setTimeout(resolve, 220)));
  expect(ring.hasAttribute("data-leaving")).toBe(false);
  expect(names().filter(Boolean)).toHaveLength(college.length);
});

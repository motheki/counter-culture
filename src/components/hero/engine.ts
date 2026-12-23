import type { BallFrame, Football } from "@/components/hero/football";
import { createFrameBudget } from "@/components/hero/quality";
import {
  CANVAS_PER_LENGTH,
  ORBIT_SEATS,
  chapterOf,
  clamp,
  damp,
  lapsBehind,
  layoutIn,
  lerp,
  mixLayout,
  orbitPose,
  scrollProgress,
  smoothstep,
  stripesFor,
  CHAPTERS,
  type Chapter,
  type Layout,
  type OrbitRing,
} from "@/components/hero/orbit";

/**
 * The hero's clock. Each frame it reads how far the page has scrolled, moves
 * the ball toward the place that chapter gives it, turns it, and lays the
 * cards out on their ring. The ball is drawn in WebGL on a small canvas that
 * follows it; the cards are ordinary elements stacked under or over that
 * canvas by depth, so the ball hides the ones passing behind it.
 *
 * The clock is the page's, not the renderer's: it places the cards before
 * three.js has arrived, and it stops, so nothing is drawn, whenever nothing on
 * the stage is moving or the stage cannot be seen.
 */

export type OrbitCards = {
  /** One element per seat of the ring, in seat order. */
  seats(): (HTMLElement | null)[];
  /** A seat has gone out of sight behind the ball and may show something else. */
  pass(seat: number): void;
  chapter(chapter: Chapter, immediate: boolean): void;
};
export type HeroEngine = {
  setFootball(football: Football | null): void;
  setCards(cards: OrbitCards | null): void;
  setPaused(paused: boolean): void;
  dispose(): void;
};

/** Radians a second: the idle spiral and the ring. */
const SPIN_RATE = 0.5;
const ORBIT_RATE = 0.2;
const RING_ROLL = -0.09;
const BALL_LAYER = 20;
/** Half a card's width in CSS pixels at full size (13.5rem wide). */
const CARD_HALF_WIDTH = 108;

export function createHeroEngine(elements: {
  /** The box the scene is drawn in, and the page section whose chapters it follows. */
  stage: HTMLElement;
  scope: HTMLElement;
  /** The element that carries the canvas. */
  ball: HTMLElement;
}): HeroEngine {
  const { stage, scope, ball } = elements;
  const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

  let football: Football | null = null;
  let cards: OrbitCards | null = null;
  let paused = false;
  let held = false;
  let onScreen = true;
  let disposed = false;
  let frame = 0;
  let last = 0;
  const budget = createFrameBudget();
  let activeUntil = 0;

  // Measured from the page, not per frame.
  let layouts: { all: Layout; league: Layout } | null = null;
  let pinned = false;
  let pinTop = 0;
  let canvasSize = 0;
  let pixelRatio = 0;
  let maxLength = 1;
  let stageWidth = 0;
  let active: boolean[] = [];
  let activeCount = 0;
  let panels: { nfl: Element | null; college: Element | null } = { nfl: null, college: null };

  // Motion.
  let time = 0;
  let pace = 1;
  let grip = 0;
  let spin = 0;
  let flick = 0;
  let tumble = 0;
  let tumbleTo = 0;
  let orbit = 0.6;
  let orbitPush = 0;
  let stripes = 1;
  let leanX = 0;
  let leanY = 0;
  let reveal = 0;
  let burst = 0;
  let place: Layout | null = null;
  let chapter: Chapter = "all";
  let lastScroll = window.scrollY;
  const pointer = { x: 0, y: 0, lastX: 0, on: false };
  const laps: number[] = [];
  // The same two records every frame, filled in afresh, rather than new ones to collect.
  const pose: BallFrame = {
    spin: 0,
    heading: 0,
    pitch: 0,
    leanX: 0,
    leanY: 0,
    bob: 0,
    stripes: 1,
    scale: 1,
    shadow: 0,
  };
  const ring: OrbitRing = { rx: 0, ry: 0, incline: 0, roll: RING_ROLL, drop: 0, perspective: 0 };
  const written: { transform: string; opacity: string; layer: string; blocked: boolean }[] = [];

  function measure() {
    const slot = (name: string) => {
      const element = stage.querySelector<HTMLElement>(`[data-ball-slot="${name}"]`);
      return element
        ? layoutIn({
            left: element.offsetLeft,
            top: element.offsetTop,
            width: element.offsetWidth,
            height: element.offsetHeight,
          })
        : null;
    };
    const all = slot("all");
    if (!all || !stage.offsetWidth) return;
    layouts = { all, league: slot("league") ?? all };
    const style = getComputedStyle(stage);
    pinned = style.position === "sticky";
    pinTop = pinned ? Number.parseFloat(style.top) || 0 : 0;
    stageWidth = stage.offsetWidth;
    maxLength = Math.max(layouts.all.length, layouts.league.length);
    const size = Math.ceil(maxLength * CANVAS_PER_LENGTH);
    const ratio = window.devicePixelRatio || 1;
    if (size !== canvasSize || ratio !== pixelRatio) {
      canvasSize = size;
      pixelRatio = ratio;
      ball.style.width = ball.style.height = `${size}px`;
      football?.resize(size, budget.ratio(ratio));
    }
    // A seat the stylesheet hides (a phone shows four) takes no place on the ring.
    active = (cards?.seats() ?? []).map((seat) => !!seat && seat.offsetParent !== null);
    activeCount = active.filter(Boolean).length;
    panels = {
      nfl: scope.querySelector('[data-hero-chapter="nfl"]'),
      college: scope.querySelector('[data-hero-chapter="college"]'),
    };
    interact();
  }

  function update(dt: number, snap: boolean) {
    if (!layouts) return true;
    const rect = stage.getBoundingClientRect();
    const scrollY = window.scrollY;
    const progress = scrollProgress({
      pinned,
      stageTop: rect.top,
      stageHeight: rect.height,
      nflTop: panels.nfl?.getBoundingClientRect().top ?? null,
      collegeTop: panels.college?.getBoundingClientRect().top ?? null,
      scrollY,
    });
    const scrolled = scrollY - lastScroll;
    lastScroll = scrollY;

    const next = chapterOf(progress);
    if (next !== chapter) {
      const direction = Math.sign(CHAPTERS.indexOf(next) - CHAPTERS.indexOf(chapter));
      chapter = next;
      cards?.chapter(next, snap);
      if (!snap) {
        flick += 6 * direction;
        tumbleTo -= Math.PI * 2 * direction;
        orbitPush += 2.2 * direction;
      }
    }

    // Time-based motion slows to a stop when paused; the scroll-driven part carries on.
    const moving = !snap && !paused;
    pace += ((moving ? 1 : 0) - pace) * (snap ? 1 : damp(5, dt));
    const step = dt * pace;
    time += step;

    const glide = smoothstep(0, 1, progress.nfl);
    const target = mixLayout(layouts.all, layouts.league, glide);
    // At the foot of the page the pinned stage is carried up under the header;
    // the ball moves down within it to stay in the part still showing.
    if (pinned) target.y += Math.max(0, pinTop - rect.top) / 2;
    if (!place || snap) place = target;
    else place = mixLayout(place, target, damp(7, dt));

    // The pointer leans the ball toward it and, moving sideways, flicks its spin.
    const centerX = rect.left + place.x;
    const centerY = rect.top + place.y;
    const offsetX = (pointer.x - centerX) / place.length;
    const offsetY = (pointer.y - centerY) / place.length;
    const near = pointer.on && moving ? 1 - smoothstep(0.7, 2.2, Math.hypot(offsetX, offsetY)) : 0;
    const sweep = dt > 0 ? (pointer.x - pointer.lastX) / dt : 0;
    pointer.lastX = pointer.x;
    if (!snap) {
      flick = clamp(flick + sweep * 0.016 * dt * near, -8, 8);
      flick *= Math.exp(-1.5 * dt);
      orbitPush *= Math.exp(-2.2 * dt);
      spin += (SPIN_RATE * pace + flick) * dt + scrolled * 0.006;
      // A card under the pointer is being read or followed: the ring waits for it.
      grip += ((held ? 1 : 0) - grip) * damp(10, dt);
      orbit += (ORBIT_RATE * pace + 0.08 * flick + orbitPush) * (1 - grip) * dt;
      tumble += (tumbleTo - tumble) * damp(2.8, dt);
    } else {
      flick = orbitPush = 0;
      tumble = tumbleTo;
    }
    leanY += (clamp(offsetX * 0.3, -0.3, 0.3) * near - leanY) * (snap ? 1 : damp(6, dt));
    leanX += (clamp(offsetY * 0.26, -0.24, 0.24) * near - leanX) * (snap ? 1 : damp(6, dt));
    stripes += (stripesFor(chapter) - stripes) * (snap ? 1 : damp(4.5, dt));

    const shown = football ? 1 : 0;
    reveal += (shown - reveal) * (snap ? 1 : damp(3, dt));
    const out = cards && (football || stage.dataset.fallback !== undefined) ? 1 : 0;
    burst += (out - burst) * (snap ? 1 : damp(2.6, dt));

    // Between its two places the ball swells toward the viewer, as if tossed.
    const toss = Math.sin(Math.PI * glide);
    const half = canvasSize / 2;
    ball.style.transform = `translate3d(${(place.x - half).toFixed(2)}px,${(place.y - half - toss * place.length * 0.06).toFixed(2)}px,0)`;
    ball.style.setProperty("--ball-scale", (place.length / maxLength).toFixed(4));
    if (football) {
      pose.spin = spin - (1 - reveal) * 5;
      pose.heading = -0.42 + 0.2 * Math.sin(time * 0.31);
      // A new chapter sends the ball end over end, once.
      pose.pitch = 0.4 + 0.07 * Math.sin(time * 0.43 + 1) + toss * 0.22 + tumble;
      pose.leanX = leanX;
      pose.leanY = leanY;
      pose.bob = 0.07 * Math.sin(time * 1.15);
      pose.stripes = stripes;
      pose.scale = (place.length / maxLength) * (0.72 + 0.28 * reveal) * (1 + 0.1 * toss);
      pose.shadow = reveal;
      football.render(pose);
    }

    const seats = cards?.seats() ?? [];
    ring.rx = place.rx * (0.3 + 0.7 * burst);
    ring.ry = place.ry * burst;
    ring.incline = place.incline;
    ring.drop = place.drop * burst;
    ring.perspective = place.rx * 4 + 900;
    for (let index = 0, order = 0; index < seats.length; index++) {
      const element = seats[index];
      const seat = ORBIT_SEATS[index];
      if (!element || !seat || !active[index]) continue;
      const angle = orbit + (Math.PI * 2 * order++) / activeCount;
      const at = orbitPose(seat, angle, ring);
      const x = place.x + at.x;
      const y = place.y + at.y + Math.sin(time * seat.bob[0] + seat.bob[1]) * 6;
      const nearness = clamp((at.z / (ring.rx || 1) + 1) / 2);
      const arrive = clamp(burst * 1.5 - index * 0.08);
      const scale = at.scale * place.cardScale * (0.5 + 0.5 * arrive);
      // Cards dim with distance and fade before the edge of the stage cuts them off.
      const edge = Math.min(x, stageWidth - x) / (CARD_HALF_WIDTH * scale);
      const opacity =
        lerp(0.6, 1, smoothstep(0.15, 0.7, nearness)) * arrive * smoothstep(0.35, 1, edge);
      // At the far point of the ring, where the ball hides it or distance dims it, a card changes.
      const lap = lapsBehind(angle);
      if (laps[index] !== undefined && laps[index] !== lap && moving) cards?.pass(index);
      laps[index] = lap;
      const style = (written[index] ??= { transform: "", opacity: "", layer: "", blocked: false });
      const transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) translate(-50%,-50%) scale(${scale.toFixed(4)})`;
      if (transform !== style.transform) element.style.transform = style.transform = transform;
      const alpha = opacity.toFixed(3);
      if (alpha !== style.opacity) element.style.opacity = style.opacity = alpha;
      const layer = String(Math.round(nearness * 9) + (at.z >= 0 ? BALL_LAYER + 1 : 1));
      if (layer !== style.layer) element.style.zIndex = style.layer = layer;
      // A card the ball covers, or one faded out, must not take a click nobody aimed at it.
      const blocked =
        opacity < 0.05 ||
        (at.z < 0 && Math.abs(at.x) < place.length * 0.5 && Math.abs(at.y) < place.length * 0.32);
      if (blocked !== style.blocked) {
        style.blocked = blocked;
        element.style.pointerEvents = blocked ? "none" : "";
      }
    }

    const settled =
      !moving &&
      Math.abs(pace) < 0.002 &&
      Math.abs(scrolled) < 0.5 &&
      Math.abs(flick) < 0.01 &&
      Math.abs(tumbleTo - tumble) < 0.002 &&
      Math.abs(target.x - place.x) + Math.abs(target.y - place.y) < 0.3 &&
      Math.abs(stripesFor(chapter) - stripes) < 0.004 &&
      Math.abs(shown - reveal) < 0.004 &&
      Math.abs(out - burst) < 0.004 &&
      Math.abs(leanX) + Math.abs(leanY) < 0.004;
    return settled;
  }

  function tick(now: number) {
    frame = 0;
    if (disposed) return;
    if (!onScreen || document.hidden) {
      last = 0;
      return;
    }
    const snap = reducedQuery.matches;
    // A window dragged to another screen changes density without changing size.
    if ((window.devicePixelRatio || 1) !== pixelRatio) measure();
    const idle =
      !snap &&
      !paused &&
      last > 0 &&
      now > activeUntil &&
      (!football || reveal > 0.99) &&
      Math.abs(flick) < 0.1 &&
      Math.abs(tumbleTo - tumble) < 0.01;
    if (!budget.due(now, idle)) {
      wake();
      return;
    }
    const elapsed = last ? now - last : 0;
    if (football && budget.sample(snap || paused ? 0 : elapsed, idle, pixelRatio)) {
      football.resize(canvasSize, budget.ratio(pixelRatio));
    }
    last = now;
    const settled = update(Math.min(elapsed / 1000, 0.1), snap);
    // With reduced motion every frame is drawn once, on demand. Otherwise the
    // loop runs while the scene is on screen and something is still moving.
    // `wake` asks for one frame however often it is called, so a measurement
    // taken above, which wakes the clock too, cannot start a second loop.
    if (snap || settled) last = 0;
    else wake();
  }
  function wake() {
    if (!frame && !disposed) frame = requestAnimationFrame(tick);
  }
  function interact() {
    activeUntil = performance.now() + 500;
    wake();
  }

  const onPointer = (event: PointerEvent) => {
    pointer.on = event.pointerType === "mouse";
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (paused || reducedQuery.matches) pointer.lastX = pointer.x;
    else interact();
  };
  const onLeave = () => {
    pointer.on = false;
    if (!paused && !reducedQuery.matches) interact();
  };
  // Holding the pointer over a card stops the ring so the card can be read and followed.
  const onOver = (event: PointerEvent) => {
    held =
      event.pointerType === "mouse" &&
      !!(event.target as Element | null)?.closest?.("[data-hero-seat]");
  };
  const onOut = () => {
    held = false;
  };
  const onDark = () => {
    football?.setDark(darkQuery.matches);
    wake();
  };
  const resize = new ResizeObserver(measure);
  resize.observe(stage);
  const watch = new IntersectionObserver(
    ([entry]) => {
      onScreen = entry.isIntersecting;
      if (onScreen) wake();
    },
    { rootMargin: "80px" },
  );
  watch.observe(stage);
  window.addEventListener("scroll", interact, { passive: true });
  window.addEventListener("pointermove", onPointer, { passive: true });
  document.addEventListener("pointerleave", onLeave);
  document.addEventListener("visibilitychange", wake);
  stage.addEventListener("pointerover", onOver);
  stage.addEventListener("pointerout", onOut);
  reducedQuery.addEventListener("change", wake);
  darkQuery.addEventListener("change", onDark);
  measure();

  return {
    setFootball(next) {
      football = next;
      if (next) {
        next.setDark(darkQuery.matches);
        if (canvasSize) next.resize(canvasSize, budget.ratio(pixelRatio));
      }
      interact();
    },
    setCards(next) {
      cards = next;
      written.length = 0;
      laps.length = 0;
      next?.chapter(chapter, true);
      measure();
    },
    setPaused(next) {
      paused = next;
      interact();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      watch.disconnect();
      window.removeEventListener("scroll", interact);
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", wake);
      stage.removeEventListener("pointerover", onOver);
      stage.removeEventListener("pointerout", onOut);
      reducedQuery.removeEventListener("change", wake);
      darkQuery.removeEventListener("change", onDark);
    },
  };
}

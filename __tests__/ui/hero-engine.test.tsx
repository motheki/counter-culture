import { expect, test, vi } from "vite-plus/test";
import { createHeroEngine } from "../../src/components/hero/engine";
import { stubGlobal } from "./stub-global";

test("the hero responds at full speed, then stops even with the pointer over the ball", () => {
  let next: FrameRequestCallback | undefined;
  let now = 100;
  stubGlobal("performance", { now: () => now });
  stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    next = callback;
    return 1;
  });
  stubGlobal("cancelAnimationFrame", () => {});
  stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: false }));
  stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const stage = document.createElement("div");
  const slot = document.createElement("div");
  slot.dataset.ballSlot = "all";
  stage.appendChild(slot);
  for (const element of [stage, slot]) {
    Object.defineProperties(element, { offsetWidth: { value: 400 }, offsetHeight: { value: 400 } });
  }
  const engine = createHeroEngine({ stage, scope: stage, ball: document.createElement("div") });
  const render = vi.fn();
  engine.setFootball({ render, resize: vi.fn(), setDark: vi.fn(), dispose: vi.fn() });
  function advance(frames: number) {
    render.mockClear();
    for (let i = 0; i < frames; i++) {
      now += 1000 / 120;
      const callback = next;
      next = undefined;
      callback?.(now);
    }
    return render.mock.calls.length;
  }
  try {
    advance(300);
    expect(advance(120)).toBe(30);
    window.dispatchEvent(new Event("scroll"));
    expect(advance(30)).toBe(30);
    advance(120);
    const move = new PointerEvent("pointermove", {
      pointerType: "mouse",
      clientX: 230,
      clientY: 170,
    });
    window.dispatchEvent(move);
    expect(advance(30)).toBe(30);
    engine.setPaused(true);
    advance(480);
    expect(next).toBeUndefined();
    window.dispatchEvent(move);
    expect(advance(120)).toBe(0);
    engine.setPaused(false);
    expect(advance(30)).toBe(30);
  } finally {
    engine.dispose();
  }
});

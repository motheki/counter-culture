import { expect, test, vi } from "vite-plus/test";
import { createHeroEngine } from "../../src/components/hero/engine";
import { stubGlobal } from "./stub-global";

test.each([60, 75, 90, 120, 144])(
  "the visible hero keeps up with %i Hz while idle and stops when paused",
  (hz) => {
    let next: FrameRequestCallback | undefined;
    let now = 100;
    stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      next = callback;
      return 1;
    });
    stubGlobal("cancelAnimationFrame", () => {});
    stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: false }));
    let visible!: (isIntersecting: boolean) => void;
    stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
          visible = (isIntersecting) => callback([{ isIntersecting }]);
        }
        observe() {}
        disconnect() {}
      },
    );
    const stage = document.createElement("div");
    const slot = document.createElement("div");
    slot.dataset.ballSlot = "all";
    stage.appendChild(slot);
    for (const element of [stage, slot]) {
      Object.defineProperties(element, {
        offsetWidth: { value: 400 },
        offsetHeight: { value: 400 },
      });
    }
    const onVisible = vi.fn();
    const engine = createHeroEngine({
      stage,
      scope: stage,
      ball: document.createElement("div"),
      onVisible,
    });
    const render = vi.fn();
    engine.setFootball({ render, resize: vi.fn(), setDark: vi.fn() });
    function advance(frames: number) {
      render.mockClear();
      for (let i = 0; i < frames; i++) {
        now += 1000 / hz;
        const callback = next;
        next = undefined;
        callback?.(now);
      }
      return render.mock.calls.length;
    }
    try {
      visible(false);
      expect(advance(30)).toBe(0);
      expect(onVisible).not.toHaveBeenCalled();
      visible(true);
      advance(300);
      expect(onVisible).toHaveBeenCalledOnce();
      visible(false);
      expect(advance(30)).toBe(0);
      visible(true);
      advance(120);
      expect(onVisible).toHaveBeenCalledOnce();
      expect(advance(hz)).toBe(hz);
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
      advance(4 * hz);
      expect(next).toBeUndefined();
      window.dispatchEvent(move);
      expect(advance(120)).toBe(0);
      engine.setPaused(false);
      expect(advance(30)).toBe(30);
    } finally {
      engine.dispose();
    }
  },
);

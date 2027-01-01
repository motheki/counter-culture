"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Pause, Play } from "lucide-react";
import { createHeroEngine, type HeroEngine, type OrbitCards } from "@/components/hero/engine";

/** How the cards, which arrive with their data, reach the stage's clock. */
export type Stage = { attach(cards: OrbitCards | null): void };
export const StageContext = createContext<Stage | null>(null);
export const useHeroStage = () => useContext(StageContext);

/**
 * The home page's scene: a football drawn with three.js, and whatever
 * `children` put on the ring around it. The drawing in the first HTML stays
 * in place until a visible stage has a WebGL frame to show.
 */
export function HeroStage({ children }: { children?: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  const ball = useRef<HTMLDivElement>(null);
  const engine = useRef<HeroEngine | null>(null);
  const cards = useRef<OrbitCards | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "fallback">("loading");
  const [paused, setPaused] = useState(false);
  const [context] = useState<Stage>(() => ({
    attach(next) {
      cards.current = next;
      engine.current?.setCards(next);
    },
  }));

  useEffect(() => {
    // Keep the browser's WebGL renderer out of the Worker upload.
    if (import.meta.env.SSR) return;
    const stageElement = stage.current;
    const ballElement = ball.current;
    if (!stageElement || !ballElement) return;
    const scope = stageElement.closest<HTMLElement>("[data-hero-scope]") ?? document.body;
    const canvas = document.createElement("canvas");
    ballElement.prepend(canvas);
    const controller = new AbortController();
    const { signal } = controller;

    // The stage owns the context even while the renderer is downloading.
    let gl: WebGL2RenderingContext | null = null;
    function stopFootball() {
      controller.abort();
      if (gl && !gl.isContextLost()) gl.getExtension("WEBGL_lose_context")?.loseContext();
      gl = null;
    }

    const startFootball = async () => {
      try {
        // Probe on the actual canvas so a successful check doubles as setup.
        gl = canvas.getContext("webgl2", { alpha: true, antialias: true });
        if (!gl) return setState("fallback");
        const { createFootball } = await import("@/components/hero/football");
        signal.throwIfAborted();
        const made = await createFootball(canvas, gl, signal);
        if (signal.aborted) return;
        running.setFootball(made);
        setState("ready");
      } catch {
        if (!signal.aborted) {
          stopFootball();
          setState("fallback");
        }
      }
    };

    const running = createHeroEngine({
      stage: stageElement,
      scope,
      ball: ballElement,
      onVisible() {
        void startFootball();
      },
    });
    engine.current = running;
    running.setCards(cards.current);
    return () => {
      stopFootball();
      engine.current = null;
      running.dispose();
      canvas.remove();
    };
  }, []);
  useEffect(() => {
    engine.current?.setPaused(paused);
  }, [paused]);

  return (
    <div ref={stage} className="hero-stage" data-state={state}>
      <div className="hero-slot" data-ball-slot="all" aria-hidden="true">
        <div ref={ball} className="hero-ball">
          <FlatFootball />
        </div>
      </div>
      <div className="hero-slot" data-ball-slot="league" />
      <StageContext value={context}>{children}</StageContext>
      <button
        type="button"
        className="hero-pause"
        aria-label={paused ? "Play the animation" : "Pause the animation"}
        onClick={() => setPaused((value) => !value)}
      >
        {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
      </button>
    </div>
  );
}

/** The ball as a drawing, for a browser that cannot run WebGL. */
function FlatFootball() {
  return (
    <svg viewBox="-120 -120 240 240" className="hero-ball-flat">
      <g transform="rotate(-23)">
        <path d="M-80 0C-48-56 48-56 80 0C48 56-48 56-80 0Z" fill="#7a3d20" />
        <path d="M-80 0C-48-56 48-56 80 0" fill="none" stroke="#5a2a14" strokeWidth="2" />
        <path
          d="M-28-9H28M-22-15v12M-11-15v12M0-15v12M11-15v12M22-15v12"
          fill="none"
          stroke="#f1ebdf"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

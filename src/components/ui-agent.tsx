"use client";

import type { createAgent } from "@ui-sdk/react/agent";
import { useEffect } from "react";

let agent: ReturnType<typeof createAgent> | undefined;

export function UiAgent() {
  useEffect(() => {
    // Only browsers with the tool registration API need the SDK's agent.
    if (import.meta.env.SSR || !("modelContext" in document)) return;
    let active = true;
    let unregister: (() => void) | undefined;
    void import("@ui-sdk/react/agent")
      .then(({ createAgent, registerTools }) => {
        if (!active) return;
        agent ??= createAgent();
        unregister = registerTools(agent, { allow: (step) => !step.confirm });
      })
      .catch(() => console.warn("Browser tools unavailable"));
    return () => {
      active = false;
      unregister?.();
    };
  }, []);
  return null;
}

const IDLE_INTERVAL = 1000 / 30;

/** Keep the ball and cards on the same clock. Carry fractional frames forward
 * so a 75 or 144 Hz screen also averages 30 idle draws a second. */
export function createFrameBudget() {
  let nextIdle = 0;
  let limit = 2;
  let samplingIdle = false;
  let elapsed = 0;
  let frames = 0;
  let fastWindows = 0;

  return {
    due(now: number, idle: boolean) {
      if (!idle) {
        nextIdle = 0;
        return true;
      }
      if (now + 1 < nextIdle) return false;
      // Ignore missed deadlines after a stall instead of drawing a burst.
      if (!nextIdle || now - nextIdle >= IDLE_INTERVAL) nextIdle = now;
      nextIdle += IDLE_INTERVAL;
      return true;
    },
    ratio(device: number) {
      return Math.min(device, limit);
    },
    /** Sample actual draws, excluding stops and changes of cadence. A slow
     * second costs half a step. Only sustained full-speed motion demonstrates
     * enough headroom to raise the resolution again. */
    sample(ms: number, idle: boolean, device: number) {
      if (ms <= 0 || ms >= 1000 || idle !== samplingIdle) {
        samplingIdle = idle;
        elapsed = frames = fastWindows = 0;
        return false;
      }
      // Bound the weight of one hitch while still counting persistently slow frames.
      elapsed += Math.min(ms, 100);
      frames++;
      if (elapsed < 1000) return false;

      const fps = (frames * 1000) / elapsed;
      elapsed = frames = 0;
      const ratio = Math.min(limit, device);
      fastWindows = !idle && fps >= 55 && limit < device ? fastWindows + 1 : 0;
      if (fps < (idle ? 24 : 45) && ratio > 1) {
        limit = ratio > 1.5 ? 1.5 : 1;
      } else if (fastWindows >= 3) {
        limit = Math.min(2, limit + 0.5);
        fastWindows = 0;
      }
      return ratio !== Math.min(device, limit);
    },
  };
}

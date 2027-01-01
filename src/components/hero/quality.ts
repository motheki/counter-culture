/** Draw every animation frame. Adapt the canvas resolution to sustained load. */
export function createFrameBudget() {
  let limit = 2;
  let elapsed = 0;
  let frames = 0;
  let fastWindows = 0;

  return {
    ratio(device: number) {
      return Math.min(device, limit);
    },
    /** Sample actual draws, excluding stops. A slow
     * second costs half a step. Only sustained full-speed motion demonstrates
     * enough headroom to raise the resolution again. */
    sample(ms: number, device: number) {
      if (ms <= 0 || ms >= 1000) {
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
      fastWindows = fps >= 55 && limit < device ? fastWindows + 1 : 0;
      if (fps < 45 && ratio > 1) {
        limit = ratio > 1.5 ? 1.5 : 1;
      } else if (fastWindows >= 3) {
        limit = Math.min(2, limit + 0.5);
        fastWindows = 0;
      }
      return ratio !== Math.min(device, limit);
    },
  };
}

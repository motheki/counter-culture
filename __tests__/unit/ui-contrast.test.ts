import { describe, expect, test } from "vite-plus/test";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../../src/globals.css", import.meta.url), "utf8");

function tokens(block: string): Record<string, string> {
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1], m[2]]),
  );
}
const light = tokens(/:root\s*\{([^}]*)\}/.exec(css)![1]);
const dark = {
  ...light,
  ...tokens(/@media \(prefers-color-scheme: dark\)\s*\{\s*:root\s*\{([^}]*)\}/.exec(css)![1]),
};

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (channels: number[]) =>
  channels
    .map((v) => v / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const mix = (a: number[], b: number[], share: number) =>
  a.map((v, i) => v * share + b[i] * (1 - share));

const surfaces = ["background", "card", "secondary", "muted", "accent"];
// [foreground token, surfaces it is drawn on, minimum ratio]
const pairs: [string, string[], number][] = [
  ["foreground", surfaces, 4.5],
  ["muted-foreground", surfaces, 4.5],
  ["primary", ["background", "card", "secondary", "muted"], 4.5],
  ["primary-foreground", ["primary"], 4.5],
  ["destructive", ["background", "card"], 4.5],
  // Control edges, focus rings and chart strokes.
  ["input", ["background", "card", "secondary"], 3],
  ["ring", ["background", "card"], 3],
  ...[1, 2, 3, 4, 5].map((n): [string, string[], number] => [
    `chart-${n}`,
    ["card", "background"],
    3,
  ]),
];

describe("theme contrast", () => {
  for (const [name, theme] of Object.entries({ light, dark }))
    for (const [token, on, minimum] of pairs)
      for (const surface of on)
        test(`${name}: ${token} on ${surface} ≥ ${minimum}:1`, () => {
          expect(theme[token], `${token} is not a hex token`).toBeDefined();
          expect(contrast(rgb(theme[token]), rgb(theme[surface]))).toBeGreaterThanOrEqual(minimum);
        });

  test("muted text keeps 4.5:1 on the translucent glass over the darkest content", () => {
    for (const [theme, share] of [
      [light, 0.88],
      [dark, 0.86],
    ] as const) {
      const glass = mix(rgb(theme.card), rgb(theme.foreground), share);
      expect(contrast(rgb(theme["muted-foreground"]), glass)).toBeGreaterThanOrEqual(4.5);
    }
    expect(css).toContain("--surface-glass: color-mix(in srgb, var(--card) 88%, transparent)");
    expect(css).toContain("--surface-glass: color-mix(in srgb, var(--card) 86%, transparent)");
  });

  test("the fallback team accent keeps 3:1 for every club color in both themes", () => {
    const steps = [0, 51, 102, 153, 204, 255];
    for (const theme of [light, dark])
      for (const r of steps)
        for (const g of steps)
          for (const b of steps) {
            const accent = mix([r, g, b], rgb(theme.foreground), 0.3);
            for (const surface of ["background", "card", "muted"])
              expect(contrast(accent, rgb(theme[surface]))).toBeGreaterThanOrEqual(3);
          }
    expect(css).toContain(
      "--team-chart: color-mix(in srgb, var(--team-color) 30%, var(--foreground))",
    );
    expect(css).toMatch(/oklch\(from var\(--team-color\) min\(l, 0\.5\)/);
    expect(css).toMatch(/oklch\(from var\(--team-color\) max\(l, 0\.78\)/);
  });

  test("blur has a solid fallback and motion and transparency preferences are honored", () => {
    expect(css).toContain("@supports (backdrop-filter: blur(1px))");
    expect(css).toContain("@media (prefers-reduced-transparency: reduce)");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    for (const level of [1, 2, 3]) expect(css).toContain(`--elevation-${level}:`);
  });
});

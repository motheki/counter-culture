import { expect, test } from "vite-plus/test";
import { createFrameBudget } from "../../src/components/hero/quality";

test.each([60, 75, 90, 120, 144])("30 idle draws per second on a %i Hz display", (hz) => {
  const budget = createFrameBudget();
  let draws = 0;
  for (let i = 0; i < hz * 10; i++) {
    if (budget.due((i * 1000) / hz, true)) draws++;
  }
  expect(draws).toBe(300);
});

test("interaction bypasses the idle deadline and a stall never queues catch-up frames", () => {
  const budget = createFrameBudget();
  expect(budget.due(100, true)).toBe(true);
  expect(budget.due(108, true)).toBe(false);
  expect(budget.due(116, false)).toBe(true);
  expect(budget.due(124, false)).toBe(true);
  expect(budget.due(132, true)).toBe(true);
  expect(budget.due(900, true)).toBe(true);
  expect(budget.due(908, true)).toBe(false);
});

test("only sustained slow draws lower resolution, with a slower recovery at full speed", () => {
  const budget = createFrameBudget();
  const sample = (frames: number, ms: number, idle = false) => {
    let changes = 0;
    for (let i = 0; i < frames; i++) {
      if (budget.sample(ms, idle, 3)) changes++;
    }
    return changes;
  };
  expect(budget.ratio(3)).toBe(2);
  expect(sample(39, 25)).toBe(0);
  expect(sample(1, 1500)).toBe(0);
  expect(sample(1, 25)).toBe(0);
  expect(sample(39, 25)).toBe(1);
  expect(budget.ratio(3)).toBe(1.5);
  expect(sample(120, 1000 / 30, true)).toBe(0);
  expect(sample(61, 50, true)).toBe(1);
  expect(budget.ratio(3)).toBe(1);
  expect(sample(180, 16)).toBe(0);
  expect(sample(15, 16)).toBe(1);
  expect(budget.ratio(3)).toBe(1.5);
  expect(sample(200, 16)).toBe(1);
  expect(budget.ratio(3)).toBe(2);
});

test("never supersample a low-density display or resize it unnecessarily", () => {
  const budget = createFrameBudget();
  for (let i = 0; i < 100; i++) expect(budget.sample(40, false, 1)).toBe(false);
  expect(budget.ratio(1)).toBe(1);
  expect(budget.ratio(0.8)).toBe(0.8);
  expect(budget.ratio(2)).toBe(2);
});

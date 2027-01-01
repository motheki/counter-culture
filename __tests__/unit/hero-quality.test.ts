import { expect, test } from "vite-plus/test";
import { createFrameBudget } from "../../src/components/hero/quality";

test("only sustained slow draws lower resolution, with a slower recovery at full speed", () => {
  const budget = createFrameBudget();
  const sample = (frames: number, ms: number) => {
    let changes = 0;
    for (let i = 0; i < frames; i++) {
      if (budget.sample(ms, 3)) changes++;
    }
    return changes;
  };
  expect(budget.ratio(3)).toBe(2);
  expect(sample(39, 25)).toBe(0);
  expect(sample(1, 1500)).toBe(0);
  expect(sample(1, 25)).toBe(0);
  expect(sample(39, 25)).toBe(1);
  expect(budget.ratio(3)).toBe(1.5);
  expect(sample(20, 50)).toBe(1);
  expect(budget.ratio(3)).toBe(1);
  expect(sample(180, 16)).toBe(0);
  expect(sample(15, 16)).toBe(1);
  expect(budget.ratio(3)).toBe(1.5);
  expect(sample(200, 16)).toBe(1);
  expect(budget.ratio(3)).toBe(2);
});

test("never supersample a low-density display or resize it unnecessarily", () => {
  const budget = createFrameBudget();
  for (let i = 0; i < 100; i++) expect(budget.sample(40, 1)).toBe(false);
  expect(budget.ratio(1)).toBe(1);
  expect(budget.ratio(0.8)).toBe(0.8);
  expect(budget.ratio(2)).toBe(2);
});

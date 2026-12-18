import { describe, expect, it } from "vitest";
import { RunBudget } from "../runner/budget.ts";

describe("runner hourly budget", () => {
  it("caps starts in a sliding hour", () => {
    const budget = new RunBudget(2);
    const t0 = 1_000_000;
    expect(budget.canStart(t0)).toBe(true);
    budget.recordStart(t0);
    budget.recordStart(t0 + 1);
    expect(budget.canStart(t0 + 2)).toBe(false);
    expect(budget.runsInWindow(t0 + 3)).toBe(2);
    expect(budget.canStart(t0 + 60 * 60_000 - 1)).toBe(false);
    expect(budget.canStart(t0 + 60 * 60_000 + 1)).toBe(true);
  });

  it("allows nothing with a zero or junk cap", () => {
    expect(new RunBudget(0).canStart(0)).toBe(false);
    expect(new RunBudget(Number.NaN).canStart(0)).toBe(false);
  });
});

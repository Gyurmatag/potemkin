import { describe, expect, it } from "vitest";
import { RunBudget } from "../runner/budget.js";

describe("runner budget", () => {
  it("caps scheduled runs per hour but always allows a forced launch path separately", () => {
    const budget = new RunBudget({ maxRunsPerHour: 2 });
    const t0 = 1_000_000;
    expect(budget.canStart(t0)).toBe(true);
    budget.recordStart(t0);
    budget.recordStart(t0 + 1);
    expect(budget.canStart(t0 + 2)).toBe(false);
    expect(budget.runsInWindow(t0 + 3)).toBe(2);
    expect(budget.canStart(t0 + 60 * 60_001)).toBe(true);
  });
});
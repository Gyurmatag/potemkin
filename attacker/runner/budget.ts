export type BudgetConfig = {
  maxRunsPerHour: number;
};

/** Tracks harness start timestamps (ms) for the hourly cap. */
export class RunBudget {
  private readonly starts: number[] = [];

  constructor(private readonly config: BudgetConfig) {}

  prune(now: number): void {
    const hourAgo = now - 60 * 60_000;
    while (this.starts.length > 0 && this.starts[0]! < hourAgo) this.starts.shift();
  }

  canStart(now: number): boolean {
    this.prune(now);
    return this.starts.length < this.config.maxRunsPerHour;
  }

  recordStart(now: number): void {
    this.prune(now);
    this.starts.push(now);
  }

  runsInWindow(now: number): number {
    this.prune(now);
    return this.starts.length;
  }
}
/** Sliding one-hour cap on harness starts (epoch ms). */
export class RunBudget {
  private readonly starts: number[] = [];
  private readonly maxRunsPerHour: number;

  constructor(maxRunsPerHour: number) {
    this.maxRunsPerHour = Math.max(0, Math.trunc(maxRunsPerHour));
  }

  private prune(now: number): void {
    const hourAgo = now - 60 * 60_000;
    while (this.starts.length > 0 && (this.starts[0] ?? 0) <= hourAgo) this.starts.shift();
  }

  canStart(now: number): boolean {
    this.prune(now);
    return this.starts.length < this.maxRunsPerHour;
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

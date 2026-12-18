import { z } from "zod";
import { RUN_OUTCOMES, type RunOutcome, type RunUsage } from "../harness/usage.ts";

/**
 * The console's runner API (web/app/api/attacker/pending), `Authorization: Bearer <ATTACKER_RUNNER_TOKEN>`.
 * GET claims the pending launch (the Theater hands it out once and marks it running);
 * POST reports "done" with the run's outcome and, when the harness produced one, its usage.
 */
export const CONSOLE_ORIGIN = "https://potemkin.shiwa.io";
const TIMEOUT_MS = 10_000;

const PendingLaunch = z.object({
  launch: z.object({ launchId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/), requestedAt: z.number() }).nullable(),
});
export type PendingLaunch = NonNullable<z.infer<typeof PendingLaunch>["launch"]>;

export const RunUsageSchema = z.object({
  model: z.string().min(1).max(64),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  reasoningTokens: z.number().int().nonnegative(),
  cachedInputTokens: z.number().int().nonnegative(),
  costUsdTicks: z.number().int().nonnegative().nullable(),
  steps: z.number().int().nonnegative(),
  httpRequests: z.number().int().nonnegative(),
  wallMs: z.number().int().nonnegative(),
  outcome: z.enum(RUN_OUTCOMES),
  sessionTag: z.string().regex(/^[a-z2-7]{8}$/).nullable(),
}) satisfies z.ZodType<RunUsage>;

export type RunDone = { launchId: string; outcome: RunOutcome; usage?: RunUsage };

export class ConsoleApi {
  private readonly token: string;
  private readonly fetchImpl: typeof fetch;

  constructor(token: string, fetchImpl: typeof fetch = (...args) => fetch(...args)) {
    this.token = token;
    this.fetchImpl = fetchImpl;
  }

  private async call(method: "GET" | "POST", body?: unknown): Promise<Response> {
    const response = await this.fetchImpl(`${CONSOLE_ORIGIN}/api/attacker/pending`, {
      method,
      headers: { authorization: `Bearer ${this.token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`${method} /api/attacker/pending answered HTTP ${response.status}.`);
    return response;
  }

  async claimPending(): Promise<PendingLaunch | null> {
    const parsed = PendingLaunch.safeParse(await (await this.call("GET")).json());
    if (!parsed.success) throw new Error("GET /api/attacker/pending returned an unexpected body.");
    return parsed.data.launch;
  }

  async reportDone(done: RunDone): Promise<void> {
    await this.call("POST", { launchId: done.launchId, state: "done", outcome: done.outcome, ...(done.usage ? { usage: done.usage } : {}) });
  }
}

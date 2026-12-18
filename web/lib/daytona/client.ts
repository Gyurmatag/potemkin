import { z } from "zod";

/**
 * Daytona REST client without bindings (pure: unit tests run it in Node with a mock fetch).
 * lib/daytona/index.ts wires it to the Worker env, the secret and Langfuse spans.
 * API: https://www.daytona.io/docs/openapi.json, toolbox: https://www.daytona.io/docs/toolbox-openapi.json,
 * preview: https://www.daytona.io/docs/en/preview-and-authentication (all read 2026-12-18).
 * Spike B (spikes/b-daytona/RESULT.md) measured every call used here against the real API.
 */

export const DAYTONA_API = "https://app.daytona.io/api";
/** Where the decoy lives inside the sandbox (the default user's home in the general snapshots). */
export const APP_DIR = "/home/daytona/app";
export const SERVER_FILE = "server.mjs";

export const Sandbox = z.object({
  id: z.string().min(1),
  state: z.string(),
  /** For file upload and process calls: `{toolboxProxyUrl}/{id}/...`. */
  toolboxProxyUrl: z.string().url(),
  labels: z.record(z.string(), z.string()).default({}),
  errorReason: z.string().nullish(),
  createdAt: z.string().nullish(),
});
export type Sandbox = z.infer<typeof Sandbox>;

export const PreviewLink = z.object({ url: z.string().url(), token: z.string().min(1) });
export type PreviewLink = z.infer<typeof PreviewLink>;

const SandboxList = z.union([
  z.array(Sandbox),
  z.object({ items: z.array(Sandbox), nextCursor: z.string().nullish() }),
]);

const ExecResult = z.object({ cmdId: z.string().nullish() }).passthrough();

/** States that will never serve again (the sandbox is gone or broken). */
export const DEAD_STATES = new Set(["destroyed", "destroying", "error", "build_failed"]);

export class DaytonaError extends Error {
  override name = "DaytonaError";
  constructor(
    readonly operation: string,
    readonly status: number | null,
    message: string,
  ) {
    super(`Daytona ${operation}: ${message}`);
  }
}

export class DaytonaNotConfiguredError extends Error {
  override name = "DaytonaNotConfiguredError";
}

/** One finished call, for spans and tests. Never carries the key, a body or a preview token. */
export type DaytonaCall = { operation: string; ms: number; ok: boolean; status: number | null };

export type DaytonaClientOptions = {
  apiKey: string;
  snapshot: string;
  autoStopMinutes: number;
  baseUrl?: string;
  fetch?: typeof fetch;
  /** Per-call timeout (ms). */
  timeoutMs?: number;
  onCall?: (call: DaytonaCall) => void;
  /** Test hook: no real waiting in unit tests. */
  sleep?: (ms: number) => Promise<void>;
};

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class DaytonaClient {
  private readonly base: string;
  private readonly doFetch: typeof fetch;
  private readonly timeoutMs: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly options: DaytonaClientOptions) {
    this.base = (options.baseUrl ?? DAYTONA_API).replace(/\/$/, "");
    this.doFetch = options.fetch ?? ((input, init) => fetch(input, init));
    this.timeoutMs = options.timeoutMs ?? 20_000;
    this.sleep = options.sleep ?? defaultSleep;
  }

  /** `POST /sandbox`: network blocked, auto-stop after inactivity, deleted on stop (no `ephemeral` field in REST). */
  async createSandbox(labels: Record<string, string>): Promise<Sandbox> {
    const body = {
      snapshot: this.options.snapshot,
      networkBlockAll: true,
      autoStopInterval: this.options.autoStopMinutes,
      autoDeleteInterval: 0,
      labels,
    };
    return Sandbox.parse(await this.api("createSandbox", "POST", "/sandbox", body));
  }

  async getSandbox(id: string): Promise<Sandbox> {
    return Sandbox.parse(await this.api("getSandbox", "GET", `/sandbox/${encodeURIComponent(id)}`));
  }

  /** Polls until `started` (spike B: about 2 s from create). Throws on a dead state or the deadline. */
  async waitStarted(id: string, timeoutMs = 60_000, everyMs = 500): Promise<Sandbox> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const sandbox = await this.getSandbox(id);
      if (sandbox.state === "started") return sandbox;
      if (DEAD_STATES.has(sandbox.state)) {
        throw new DaytonaError("waitStarted", null, `sandbox ${id} is ${sandbox.state}${sandbox.errorReason ? `: ${sandbox.errorReason.slice(0, 200)}` : ""}`);
      }
      if (Date.now() > deadline) throw new DaytonaError("waitStarted", null, `sandbox ${id} still ${sandbox.state} after ${timeoutMs} ms`);
      await this.sleep(everyMs);
    }
  }

  /** `GET /sandbox?labels=<json>` (all pages). */
  async listSandboxes(labels?: Record<string, string>): Promise<Sandbox[]> {
    const out: Sandbox[] = [];
    let cursor: string | null | undefined;
    for (let page = 0; page < 20; page++) {
      const query = new URLSearchParams({ limit: "200" });
      if (labels && Object.keys(labels).length > 0) query.set("labels", JSON.stringify(labels));
      if (cursor) query.set("cursor", cursor);
      const parsed = SandboxList.parse(await this.api("listSandboxes", "GET", `/sandbox?${query}`));
      if (Array.isArray(parsed)) return parsed;
      out.push(...parsed.items);
      cursor = parsed.nextCursor;
      if (!cursor) break;
    }
    return out;
  }

  /** `PUT /sandbox/{id}/labels` replaces every label (the pool's claim marker). */
  async replaceLabels(id: string, labels: Record<string, string>): Promise<Record<string, string>> {
    const result = await this.api("replaceLabels", "PUT", `/sandbox/${encodeURIComponent(id)}/labels`, { labels });
    return z.object({ labels: z.record(z.string(), z.string()) }).passthrough().parse(result).labels;
  }

  /** `POST {toolboxProxyUrl}/{id}/files/upload-v2?path=...` with a raw octet-stream body (spike B). */
  async uploadFile(sandbox: Sandbox, path: string, content: string | Uint8Array<ArrayBuffer>): Promise<void> {
    await this.toolbox("uploadFile", sandbox, "POST", `/files/upload-v2?path=${encodeURIComponent(path)}`, {
      body: typeof content === "string" ? new TextEncoder().encode(content) : content,
      contentType: "application/octet-stream",
    });
  }

  /** A fresh process session, then the command with `runAsync: true` (exec has no env field). */
  async startProcess(sandbox: Sandbox, sessionId: string, command: string): Promise<{ cmdId: string | null }> {
    await this.toolbox("createSession", sandbox, "POST", "/process/session", { json: { sessionId } });
    const result = await this.toolbox("exec", sandbox, "POST", `/process/session/${encodeURIComponent(sessionId)}/exec`, {
      json: { command, runAsync: true },
    });
    return { cmdId: ExecResult.parse(result ?? {}).cmdId ?? null };
  }

  /** `GET /sandbox/{id}/ports/{port}/preview-url`: `{url, token}`; the token changes on every restart. */
  async previewLink(id: string, port = 3000): Promise<PreviewLink> {
    return PreviewLink.parse(await this.api("previewLink", "GET", `/sandbox/${encodeURIComponent(id)}/ports/${port}/preview-url`));
  }

  /** `DELETE /sandbox/{id}`. A sandbox that is already gone counts as deleted. */
  async deleteSandbox(id: string): Promise<void> {
    try {
      await this.api("deleteSandbox", "DELETE", `/sandbox/${encodeURIComponent(id)}`);
    } catch (error) {
      if (error instanceof DaytonaError && error.status === 404) return;
      throw error;
    }
  }

  private async api(operation: string, method: string, path: string, json?: unknown): Promise<unknown> {
    return this.call(operation, `${this.base}${path}`, method, json === undefined ? {} : { json });
  }

  private async toolbox(
    operation: string,
    sandbox: Sandbox,
    method: string,
    path: string,
    body: { json?: unknown; body?: Uint8Array<ArrayBuffer>; contentType?: string },
  ): Promise<unknown> {
    const base = `${sandbox.toolboxProxyUrl.replace(/\/$/, "")}/${encodeURIComponent(sandbox.id)}`;
    return this.call(operation, `${base}${path}`, method, body);
  }

  private async call(
    operation: string,
    url: string,
    method: string,
    payload: { json?: unknown; body?: Uint8Array<ArrayBuffer>; contentType?: string },
  ): Promise<unknown> {
    const started = Date.now();
    const headers: Record<string, string> = { authorization: `Bearer ${this.options.apiKey}` };
    let body: BodyInit | undefined;
    if (payload.json !== undefined) {
      headers["content-type"] = "application/json";
      body = JSON.stringify(payload.json);
    } else if (payload.body !== undefined) {
      headers["content-type"] = payload.contentType ?? "application/octet-stream";
      body = payload.body;
    }
    let status: number | null = null;
    try {
      const response = await this.doFetch(url, { method, headers, body, signal: AbortSignal.timeout(this.timeoutMs) });
      status = response.status;
      const text = await response.text();
      if (!response.ok) {
        // Daytona error bodies are short JSON messages; never echo a request body or header.
        throw new DaytonaError(operation, response.status, `HTTP ${response.status} ${redact(text).slice(0, 200)}`);
      }
      this.options.onCall?.({ operation, ms: Date.now() - started, ok: true, status });
      if (!text) return null;
      try {
        return JSON.parse(text) as unknown;
      } catch {
        return text;
      }
    } catch (error) {
      this.options.onCall?.({ operation, ms: Date.now() - started, ok: false, status });
      if (error instanceof DaytonaError) throw error;
      const reason = error instanceof Error ? error.name : "error";
      throw new DaytonaError(operation, status, reason === "TimeoutError" ? `timed out after ${this.timeoutMs} ms` : reason);
    }
  }
}

/** Drops anything token-like from an error text before it reaches a log or an exception. */
function redact(text: string): string {
  return text.replace(/[A-Za-z0-9_\-.]{24,}/g, "[redacted]");
}

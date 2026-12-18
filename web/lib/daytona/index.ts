import { env } from "cloudflare:workers";
import { secret } from "@/lib/env";
import { startTrace, type Span } from "@/lib/obs/langfuse";
import {
  APP_DIR,
  DaytonaClient,
  DaytonaNotConfiguredError,
  SERVER_FILE,
  type PreviewLink,
  type Sandbox,
} from "./client";

/**
 * Daytona REST client for the Worker (DECISIONS D9; the SDK needs Node). Owner: task 06.
 * Every call has a timeout (lib/daytona/client.ts) and a Langfuse span: pass a parent span to group
 * the calls of one operation (e.g. an assignment); without one, each call gets its own trace.
 * Base URL https://app.daytona.io/api, `Authorization: Bearer DAYTONA_API_KEY`.
 * https://www.daytona.io/docs/openapi.json · https://www.daytona.io/docs/toolbox-openapi.json (read 2026-12-18)
 */
export type { PreviewLink, Sandbox };
export { APP_DIR, DaytonaError, DaytonaNotConfiguredError, SERVER_FILE } from "./client";

export function daytonaConfigured(): boolean {
  return secret("DAYTONA_API_KEY") !== undefined;
}

function client(): DaytonaClient {
  const apiKey = secret("DAYTONA_API_KEY");
  if (!apiKey) throw new DaytonaNotConfiguredError("DAYTONA_API_KEY is not set.");
  return new DaytonaClient({
    apiKey,
    snapshot: String(env.DAYTONA_SNAPSHOT || "daytona-small"),
    autoStopMinutes: Number(env.SANDBOX_AUTOSTOP_MIN) || 15,
  });
}

/** Runs one Daytona call inside a span (child of `parent`, or its own trace). */
async function traced<T>(
  name: string,
  parent: Span | undefined,
  attributes: Record<string, string | number>,
  fn: (c: DaytonaClient) => Promise<T>,
): Promise<T> {
  const trace = parent ? null : startTrace(`daytona.${name}`, { "langfuse.trace.tags": "daytona" });
  const span = parent ? parent.child(`daytona.${name}`, attributes) : trace!.span(`daytona.${name}`, attributes);
  try {
    const result = await fn(client());
    span.end();
    return result;
  } catch (error) {
    span.end({}, error);
    throw error;
  } finally {
    void trace?.flush();
  }
}

/** `POST /api/sandbox { snapshot: DAYTONA_SNAPSHOT, networkBlockAll: true, autoStopInterval, autoDeleteInterval: 0, labels }`. */
export async function createSandbox(labels: Record<string, string>, parent?: Span): Promise<Sandbox> {
  return traced("createSandbox", parent, {}, (c) => c.createSandbox(labels));
}

export async function getSandbox(sandboxId: string, parent?: Span): Promise<Sandbox> {
  return traced("getSandbox", parent, { "sandbox.id": sandboxId }, (c) => c.getSandbox(sandboxId));
}

/** Polls the sandbox until it is `started`. */
export async function waitStarted(sandboxId: string, parent?: Span, timeoutMs = 60_000): Promise<Sandbox> {
  return traced("waitStarted", parent, { "sandbox.id": sandboxId }, (c) => c.waitStarted(sandboxId, timeoutMs));
}

/** `GET /api/sandbox?labels=...`: the pool and the assigned shadows. */
export async function listSandboxes(labels?: Record<string, string>, parent?: Span): Promise<Sandbox[]> {
  return traced("listSandboxes", parent, {}, (c) => c.listSandboxes(labels));
}

/** `PUT /api/sandbox/{id}/labels` (replaces all labels). */
export async function replaceLabels(sandboxId: string, labels: Record<string, string>, parent?: Span): Promise<Record<string, string>> {
  return traced("replaceLabels", parent, { "sandbox.id": sandboxId }, (c) => c.replaceLabels(sandboxId, labels));
}

/** `POST {toolboxProxyUrl}/{id}/files/upload-v2?path=/home/daytona/app/.env` (env vars only exist at create time). */
export async function uploadEnv(sandbox: Sandbox, dotenv: string, parent?: Span): Promise<void> {
  return traced("uploadEnv", parent, { "sandbox.id": sandbox.id }, (c) => c.uploadFile(sandbox, `${APP_DIR}/.env`, dotenv));
}

/** Uploads the bundled decoy (`server.mjs`). */
export async function uploadServer(sandbox: Sandbox, serverJs: string, parent?: Span): Promise<void> {
  return traced("uploadServer", parent, { "sandbox.id": sandbox.id, bytes: serverJs.length }, (c) =>
    c.uploadFile(sandbox, `${APP_DIR}/${SERVER_FILE}`, serverJs),
  );
}

/** Process session, then `cd /home/daytona/app && node server.mjs` with `runAsync: true`. */
export async function startServer(sandbox: Sandbox, parent?: Span): Promise<void> {
  await traced("startServer", parent, { "sandbox.id": sandbox.id }, (c) =>
    c.startProcess(sandbox, `village-${Date.now().toString(36)}`, `cd ${APP_DIR} && exec node ${SERVER_FILE}`),
  );
}

/** `GET /api/sandbox/{id}/ports/{port}/preview-url`; the token changes on every restart. */
export async function previewLink(sandboxId: string, port = 3000, parent?: Span): Promise<PreviewLink> {
  return traced("previewLink", parent, { "sandbox.id": sandboxId }, (c) => c.previewLink(sandboxId, port));
}

/** `DELETE /api/sandbox/{id}` (already gone counts as deleted). */
export async function deleteSandbox(sandboxId: string, parent?: Span): Promise<void> {
  return traced("deleteSandbox", parent, { "sandbox.id": sandboxId }, (c) => c.deleteSandbox(sandboxId));
}

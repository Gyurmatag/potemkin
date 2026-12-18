import { describe, expect, it } from "vitest";
import { DaytonaClient, DaytonaError, type DaytonaCall } from "@/lib/daytona/client";

type Seen = { method: string; url: string; headers: Record<string, string>; body: string | null; bodyType: string };

const SANDBOX = {
  id: "sb-1",
  state: "started",
  toolboxProxyUrl: "https://proxy.app.daytona.io/toolbox",
  labels: { app: "potemkin", role: "shadow" },
};

function mock(responses: ((seen: Seen) => Response)[]) {
  const seen: Seen[] = [];
  const calls: DaytonaCall[] = [];
  const fetchMock = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = init?.body;
    const entry: Seen = {
      method: init?.method ?? "GET",
      url: String(input),
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: body === undefined || body === null ? null : typeof body === "string" ? body : new TextDecoder().decode(body as Uint8Array),
      bodyType: body instanceof Uint8Array ? "bytes" : typeof body,
    };
    seen.push(entry);
    const next = responses.shift();
    if (!next) throw new Error(`unexpected call ${entry.method} ${entry.url}`);
    return next(entry);
  }) as typeof fetch;
  const client = new DaytonaClient({
    apiKey: "test-key",
    snapshot: "daytona-small",
    autoStopMinutes: 15,
    fetch: fetchMock,
    onCall: (c) => calls.push(c),
    sleep: async () => undefined,
  });
  return { client, seen, calls };
}

const json = (value: unknown, status = 200) => () => Response.json(value, { status });

describe("Daytona REST client request shapes (openapi.json, spike B)", () => {
  it("creates a network-blocked, auto-deleting sandbox with labels", async () => {
    const { client, seen, calls } = mock([json({ ...SANDBOX, state: "creating" })]);
    const sandbox = await client.createSandbox({ app: "potemkin", role: "shadow", pool: "warming" });
    expect(sandbox.id).toBe("sb-1");
    expect(seen[0].method).toBe("POST");
    expect(seen[0].url).toBe("https://app.daytona.io/api/sandbox");
    expect(seen[0].headers.authorization).toBe("Bearer test-key");
    expect(JSON.parse(seen[0].body!)).toEqual({
      snapshot: "daytona-small",
      networkBlockAll: true,
      autoStopInterval: 15,
      autoDeleteInterval: 0,
      labels: { app: "potemkin", role: "shadow", pool: "warming" },
    });
    expect(calls).toEqual([expect.objectContaining({ operation: "createSandbox", ok: true, status: 200 })]);
  });

  it("lists by JSON-encoded labels and follows the cursor", async () => {
    const { client, seen } = mock([json({ items: [SANDBOX], nextCursor: "c2" }), json({ items: [{ ...SANDBOX, id: "sb-2" }], nextCursor: null })]);
    const list = await client.listSandboxes({ app: "potemkin" });
    expect(list.map((s) => s.id)).toEqual(["sb-1", "sb-2"]);
    const first = new URL(seen[0].url);
    expect(first.pathname).toBe("/api/sandbox");
    expect(JSON.parse(first.searchParams.get("labels")!)).toEqual({ app: "potemkin" });
    expect(new URL(seen[1].url).searchParams.get("cursor")).toBe("c2");
  });

  it("uploads files to the toolbox with a raw octet-stream body", async () => {
    const { client, seen } = mock([() => new Response(null, { status: 200 })]);
    await client.uploadFile(SANDBOX, "/home/daytona/app/.env", "SESSION_TAG=abc\n");
    expect(seen[0].method).toBe("POST");
    expect(seen[0].url).toBe("https://proxy.app.daytona.io/toolbox/sb-1/files/upload-v2?path=%2Fhome%2Fdaytona%2Fapp%2F.env");
    expect(seen[0].headers["content-type"]).toBe("application/octet-stream");
    expect(seen[0].bodyType).toBe("bytes");
    expect(seen[0].body).toBe("SESSION_TAG=abc\n");
  });

  it("starts the server in a process session with runAsync", async () => {
    const { client, seen } = mock([() => new Response(null, { status: 201 }), json({ cmdId: "cmd-1" })]);
    const result = await client.startProcess(SANDBOX, "village-1", "cd /home/daytona/app && exec node server.mjs");
    expect(result.cmdId).toBe("cmd-1");
    expect(seen[0].url).toBe("https://proxy.app.daytona.io/toolbox/sb-1/process/session");
    expect(JSON.parse(seen[0].body!)).toEqual({ sessionId: "village-1" });
    expect(seen[1].url).toBe("https://proxy.app.daytona.io/toolbox/sb-1/process/session/village-1/exec");
    expect(JSON.parse(seen[1].body!)).toEqual({ command: "cd /home/daytona/app && exec node server.mjs", runAsync: true });
  });

  it("reads the preview link for port 3000 and replaces labels", async () => {
    const { client, seen } = mock([
      json({ sandboxId: "sb-1", url: "https://3000-sb-1.daytonaproxy01.eu", token: "tok" }),
      json({ labels: { app: "potemkin", pool: "assigned" } }),
    ]);
    expect(await client.previewLink("sb-1", 3000)).toEqual({ url: "https://3000-sb-1.daytonaproxy01.eu", token: "tok" });
    expect(seen[0].url).toBe("https://app.daytona.io/api/sandbox/sb-1/ports/3000/preview-url");
    await client.replaceLabels("sb-1", { app: "potemkin", pool: "assigned" });
    expect(seen[1].method).toBe("PUT");
    expect(seen[1].url).toBe("https://app.daytona.io/api/sandbox/sb-1/labels");
    expect(JSON.parse(seen[1].body!)).toEqual({ labels: { app: "potemkin", pool: "assigned" } });
  });

  it("treats a 404 on delete as deleted, and other errors as DaytonaError without echoing secrets", async () => {
    const gone = mock([json({ message: "not found" }, 404)]);
    await expect(gone.client.deleteSandbox("sb-1")).resolves.toBeUndefined();
    expect(gone.seen[0].method).toBe("DELETE");

    const broken = mock([json({ message: "bad token abcdefghijklmnopqrstuvwxyz0123456789" }, 401)]);
    const error = await broken.client.deleteSandbox("sb-1").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DaytonaError);
    expect((error as DaytonaError).status).toBe(401);
    expect((error as Error).message).not.toContain("abcdefghijklmnopqrstuvwxyz0123456789");
    expect((error as Error).message).not.toContain("test-key");
  });

  it("waits until started and fails fast on an error state", async () => {
    const ok = mock([json({ ...SANDBOX, state: "creating" }), json({ ...SANDBOX, state: "starting" }), json(SANDBOX)]);
    await expect(ok.client.waitStarted("sb-1", 10_000, 1)).resolves.toMatchObject({ state: "started" });
    expect(ok.seen).toHaveLength(3);

    const failed = mock([json({ ...SANDBOX, state: "error", errorReason: "no capacity" })]);
    await expect(failed.client.waitStarted("sb-1", 10_000, 1)).rejects.toThrow(/error: no capacity/);
  });
});

// Spike B (cursor/02-spikes.md): Daytona REST without the SDK, the way the Worker will call it.
// Real calls with the real key, no mocks. Prints timings and states only: never the key, never the
// preview token. Usage (from the repo root): DAYTONA_API_KEY=... node spikes/b-daytona/spike.mjs
// API: https://www.daytona.io/docs/openapi.json, toolbox: https://www.daytona.io/docs/toolbox-openapi.json (read 2026-12-18)
const API = "https://app.daytona.io/api";
const KEY = process.env.DAYTONA_API_KEY;
if (!KEY) throw new Error("DAYTONA_API_KEY is not set");
// SPIKE_SNAPSHOT: a general Daytona snapshot (e.g. daytona-small) when the key may not create snapshots.
const SNAPSHOT = process.env.SPIKE_SNAPSHOT ?? "potemkin-spike-node";
const IMAGE = "node:22.24.0-bookworm-slim"; // exact tag (latest/lts/stable are rejected), amd64 available
const APP = "/home/daytona/app";
const auth = { authorization: `Bearer ${KEY}` };
const t0 = performance.now();
const ms = (from) => Math.round(performance.now() - from);
const out = { image: IMAGE, steps: {} };

async function api(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { ...auth, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(60_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
const sleep = (n) => new Promise((r) => setTimeout(r, n));
async function waitFor(what, fn, ok, timeoutMs, everyMs = 1000) {
  const start = performance.now();
  for (;;) {
    const value = await fn();
    if (ok(value)) return value;
    if (performance.now() - start > timeoutMs) throw new Error(`${what}: timed out, last ${JSON.stringify(value)?.slice(0, 200)}`);
    await sleep(everyMs);
  }
}

let sandbox;
try {
  // 1. Snapshot from a public image (once; reused afterwards).
  let s = performance.now();
  let snap = await api("GET", `/snapshots/${SNAPSHOT}`).catch(() => null);
  if (!snap && !process.env.SPIKE_SNAPSHOT) {
    snap = await api("POST", "/snapshots", { name: SNAPSHOT, imageName: IMAGE, entrypoint: ["sleep", "infinity"], cpu: 1, memory: 1, disk: 3 });
  }
  snap = await waitFor("snapshot", () => api("GET", `/snapshots/${SNAPSHOT}`), (x) => x.state === "active" || x.state === "error" || x.state === "build_failed", 15 * 60_000, 5000);
  out.steps.snapshot = { ms: ms(s), state: snap.state, reused: ms(s) < 3000 };
  if (snap.state !== "active") throw new Error(`snapshot state ${snap.state}: ${snap.errorReason ?? ""}`);

  // 2. Pool-style sandbox: created without env, network blocked, auto-stop 15 min, deleted on stop.
  s = performance.now();
  sandbox = await api("POST", "/sandbox", {
    snapshot: SNAPSHOT,
    networkBlockAll: true,
    autoStopInterval: 15,
    autoDeleteInterval: 0,
    labels: { app: "potemkin", spike: "b" },
  });
  sandbox = await waitFor("sandbox start", () => api("GET", `/sandbox/${sandbox.id}`), (x) => x.state === "started" || x.state === "error", 5 * 60_000);
  out.steps.create = { ms: ms(s), state: sandbox.state, cpu: sandbox.cpu, memory: sandbox.memory, networkBlockAll: sandbox.networkBlockAll };
  if (sandbox.state !== "started") throw new Error(`sandbox state ${sandbox.state}: ${sandbox.errorReason ?? ""}`);
  const tb = `${sandbox.toolboxProxyUrl.replace(/\/$/, "")}/${sandbox.id}`;
  const toolbox = async (method, path, body, contentType = "application/json") => {
    const res = await fetch(tb + path, {
      method,
      headers: { ...auth, ...(body !== undefined ? { "content-type": contentType } : {}) },
      body: body === undefined ? undefined : contentType === "application/json" ? JSON.stringify(body) : body,
      signal: AbortSignal.timeout(60_000),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`toolbox ${method} ${path}: HTTP ${res.status} ${text.slice(0, 300)}`);
    try { return text ? JSON.parse(text) : null; } catch { return text; }
  };

  const nodeVersion = await toolbox("POST", "/process/execute", { command: "node --version", timeout: 10 }).catch((e) => ({ result: e.message }));
  out.steps.node = String(nodeVersion?.result ?? "").trim();

  // 3. Assignment: upload the app and the session .env (raw body), then start the server async.
  const server = `
const http = require("node:http");
const fs = require("node:fs");
const env = Object.fromEntries(fs.readFileSync(__dirname + "/.env", "utf8").split("\\n").filter(Boolean).map((l) => l.split("=")));
http.createServer((req, res) => {
  if (req.url === "/go") { res.writeHead(302, { location: "http://localhost:3000/app" }); return res.end(); }
  res.writeHead(200, { "content-type": "application/json", "x-served-by": "village" });
  res.end(JSON.stringify({ path: req.url, tag: env.SESSION_TAG, host: req.headers.host, xff: req.headers["x-forwarded-for"] ?? null }));
}).listen(3000);`;
  s = performance.now();
  await toolbox("POST", `/files/upload-v2?path=${encodeURIComponent(APP + "/server.js")}`, server, "application/octet-stream");
  await toolbox("POST", `/files/upload-v2?path=${encodeURIComponent(APP + "/.env")}`, "SESSION_TAG=spikeb\n", "application/octet-stream");
  const upload = ms(s);
  s = performance.now();
  await toolbox("POST", "/process/session", { sessionId: "village" });
  const exec = await toolbox("POST", "/process/session/village/exec", { command: `cd ${APP} && node server.js`, runAsync: true });
  const execMs = ms(s);
  s = performance.now();
  const preview = await api("GET", `/sandbox/${sandbox.id}/ports/3000/preview-url`);
  const previewMs = ms(s);
  const ph = { "x-daytona-preview-token": preview.token, "X-Daytona-Skip-Preview-Warning": "true" };
  s = performance.now();
  const first = await waitFor(
    "first response",
    async () => {
      try {
        const r = await fetch(preview.url.replace(/\/$/, "") + "/hello", { headers: ph, signal: AbortSignal.timeout(10_000) });
        return { status: r.status, servedBy: r.headers.get("x-served-by"), body: await r.text() };
      } catch (e) {
        return { error: String(e.cause?.code ?? e.message) };
      }
    },
    (x) => x.status === 200 && x.servedBy === "village",
    60_000,
    500,
  );
  out.steps.assign = { uploadMs: upload, execMs, cmdId: Boolean(exec?.cmdId), previewUrlMs: previewMs, firstResponseMs: ms(s), previewHost: new URL(preview.url).host, body: JSON.parse(first.body) };

  // 4. Proxy behaviour: steady-state latency (5 requests) and the Location header.
  const lat = [];
  for (let i = 0; i < 5; i++) {
    const a = performance.now();
    await (await fetch(preview.url.replace(/\/$/, "") + "/x" + i, { headers: ph })).text();
    lat.push(ms(a));
  }
  const redirect = await fetch(preview.url.replace(/\/$/, "") + "/go", { headers: ph, redirect: "manual" });
  const noToken = await fetch(preview.url.replace(/\/$/, "") + "/hello", { redirect: "manual" });
  out.steps.proxy = { latencyMs: lat, redirectStatus: redirect.status, location: redirect.headers.get("location"), withoutTokenStatus: noToken.status };

  // 5. How closed is networkBlockAll on this tier?
  s = performance.now();
  const probe = await toolbox("POST", "/process/execute", {
    command: `node -e "Promise.allSettled(['https://registry.npmjs.org','https://api.avax-test.network/ext/bc/C/rpc','https://example.com','http://169.254.169.254'].map(u=>fetch(u,{signal:AbortSignal.timeout(5000)}).then(r=>u+' '+r.status))).then(rs=>console.log(JSON.stringify(rs.map(r=>r.status==='fulfilled'?r.value:'blocked: '+(r.reason.cause?.code||r.reason.name)))))"`,
    timeout: 30,
  });
  out.steps.network = { ms: ms(s), exitCode: probe?.exitCode, result: String(probe?.result ?? "").trim().slice(0, 500) };

  // 6. Native warm pools: allowed for this organization?
  out.steps.warmPools = await api("GET", "/warm-pools").then((x) => ({ ok: true, count: Array.isArray(x) ? x.length : x?.items?.length ?? null })).catch((e) => ({ ok: false, error: e.message.slice(0, 200) }));
} catch (e) {
  out.error = e.message;
} finally {
  if (sandbox?.id) {
    const s = performance.now();
    await api("DELETE", `/sandbox/${sandbox.id}`).then(() => (out.steps.delete = { ms: ms(s) })).catch((e) => (out.steps.delete = { error: e.message.slice(0, 200) }));
  }
  out.totalMs = ms(t0);
  console.log(JSON.stringify(out, null, 2));
}

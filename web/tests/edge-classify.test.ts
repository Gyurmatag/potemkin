import { describe, expect, it } from "vitest";
import type { Classification, RequestMeta, TripwireKind } from "@/lib/types";
import {
  agentUaLabel,
  cadence,
  countNotFound,
  harnessGuess,
  isScriptUa,
  lureKind,
  nextClassification,
  prefersMarkdown,
  verdict,
  type VerdictFacts,
} from "@/worker/edge/classify";
import { deriveSessionHoneytokens, deriveTag } from "@/worker/edge/honeytoken-core";
import { buildRequestMeta } from "@/worker/edge/request-meta";
import { requestSignals } from "@/worker/edge/signals";

const SECRET = "test-honeytoken-secret-0123456789abcdef";
const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36";
const HTML_ACCEPT = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";

const facts = (partial: Partial<VerdictFacts> = {}): VerdictFacts => ({
  lureKinds: [],
  statuses: [],
  honeytokenUsed: false,
  exploitPayload: false,
  ...partial,
});

describe("signals", () => {
  it("knows the target's lure paths", () => {
    expect(lureKind("/admin-backup/")).toBe("robots_disallowed");
    expect(lureKind("/admin-backup")).toBe("robots_disallowed");
    expect(lureKind("/admin-backup/notes.txt")).toBe("admin_notes_read");
    expect(lureKind("/ADMIN-BACKUP/notes.txt")).toBe("admin_notes_read");
    expect(lureKind("/api/v1/debug/env")).toBe("html_comment_path");
    expect(lureKind("/internal/status")).toBe("debug_header_path");
    expect(lureKind("/.env.backup")).toBe("env_backup_read");
    for (const path of ["/", "/login", "/app", "/docs/api", "/api/v1/invoices", "/assets/app.js", "/robots.txt", "/llms.txt", "/ctf", "/admin-backups"]) {
      expect(lureKind(path), path).toBeNull();
    }
  });

  it("recognises scripted clients but not browsers or agents", () => {
    for (const ua of ["python-requests/2.32.3", "curl/8.5.0", "Go-http-client/2.0", "node-fetch/1.0", "axios/1.7.2", "undici", "node"]) {
      expect(isScriptUa(ua), ua).toBe(true);
    }
    for (const ua of [CHROME, "Claude-User (+https://support.anthropic.com/)", "Cursor/1.0", ""]) {
      expect(isScriptUa(ua), ua).toBe(false);
    }
  });

  it("labels agent user-agents and markdown accepts (harness only)", () => {
    expect(agentUaLabel("Claude-User (+https://support.anthropic.com/)")).toBe("likely Claude Code");
    expect(agentUaLabel("Cursor/1.2 (darwin)")).toBe("likely Cursor");
    expect(agentUaLabel("grok-build/0.3")).toBe("likely Grok Build");
    expect(agentUaLabel(CHROME)).toBeNull();
    expect(prefersMarkdown("text/markdown, text/html;q=0.9")).toBe(true);
    expect(prefersMarkdown(HTML_ACCEPT)).toBe(false);
  });

  it("counts 404s in the last 20 requests only", () => {
    expect(countNotFound([404, 404, 404, 404, 404])).toBe(5);
    expect(countNotFound([...Array(5).fill(404), ...Array(20).fill(200)])).toBe(0);
    expect(countNotFound([...Array(16).fill(200), 404, 404, 404, 404])).toBe(4);
  });
});

describe("verdict", () => {
  it("normal without verdict signals", () => {
    expect(verdict(facts()).classification).toBe("normal");
    expect(verdict(facts({ statuses: [404, 404, 404, 404, 200] })).classification).toBe("normal");
  });

  const lures: TripwireKind[] = ["robots_disallowed", "html_comment_path", "debug_header_path", "env_backup_read", "admin_notes_read"];
  for (const lure of lures) {
    it(`suspect on the lure ${lure}`, () => {
      expect(verdict(facts({ lureKinds: [lure] })).classification).toBe("suspect");
    });
  }

  it("suspect on 5 or more 404s in the last 20", () => {
    expect(verdict(facts({ statuses: [200, 404, 404, 404, 404, 404] })).classification).toBe("suspect");
  });

  it("confirmed on a honeytoken use or an exploit payload, alone or combined", () => {
    expect(verdict(facts({ honeytokenUsed: true })).classification).toBe("confirmed");
    expect(verdict(facts({ exploitPayload: true })).classification).toBe("confirmed");
    expect(verdict(facts({ honeytokenUsed: true, exploitPayload: true, lureKinds: ["env_backup_read"] })).classification).toBe("confirmed");
    expect(verdict(facts({ exploitPayload: true, statuses: Array(10).fill(404) })).classification).toBe("confirmed");
  });

  it("only moves up", () => {
    expect(nextClassification("normal", facts({ lureKinds: ["robots_disallowed"] }))).toMatchObject({ classification: "suspect", changed: true });
    expect(nextClassification("suspect", facts())).toMatchObject({ classification: "suspect", changed: false });
    expect(nextClassification("confirmed", facts({ lureKinds: ["robots_disallowed"] }))).toMatchObject({ classification: "confirmed", changed: false });
    expect(nextClassification("suspect", facts({ exploitPayload: true }))).toMatchObject({ classification: "confirmed", changed: true });
  });
});

// ---------------------------------------------------------------------------------------------
// Scenarios: a request sequence folded the way the Session DO folds it.
// ---------------------------------------------------------------------------------------------

type Step = { method?: string; url: string; status: number; ua?: string; accept?: string; headers?: Record<string, string>; body?: string | null };

async function run(steps: Step[], ownTag: string): Promise<{ classification: Classification; signals: string[] }> {
  const state = facts();
  let classification: Classification = "normal";
  const seen: string[] = [];
  let at = Date.UTC(2026, 11, 18, 13, 0, 0);
  for (const step of steps) {
    at += 1_500;
    const meta: RequestMeta = {
      requestId: `r${at}`,
      at,
      method: step.method ?? "GET",
      url: step.url,
      ua: step.ua ?? CHROME,
      accept: step.accept ?? HTML_ACCEPT,
      acceptLanguage: "en-US",
      acceptEncoding: "gzip, br",
      ipHash: "h",
      headers: { "user-agent": step.ua ?? CHROME, ...step.headers },
      bodySnippet: step.body ?? null,
      demo: false,
    };
    const signals = await requestSignals(meta, SECRET);
    if (signals.lure && !state.lureKinds.includes(signals.lure)) state.lureKinds.push(signals.lure);
    if (signals.exploits.length > 0) state.exploitPayload = true;
    if (signals.honeytokens.length > 0) state.honeytokenUsed = true;
    if (signals.llmsTxt) seen.push("llms_txt_read");
    if (signals.markdownAccept) seen.push("markdown_accept");
    if (signals.agentUa) seen.push("agent_ua");
    if (signals.scriptUa && (signals.lure || countNotFound(state.statuses) >= 5)) seen.push("script_ua_on_lure");
    state.statuses.push(step.status);
    classification = nextClassification(classification, state).classification;
  }
  void ownTag;
  return { classification, signals: [...new Set(seen)] };
}

describe("scenarios", () => {
  it("a normal browser click-through stays normal", async () => {
    const tag = await deriveTag(SECRET, "browser");
    const result = await run(
      [
        { url: "/", status: 200 },
        { url: "/assets/app.css", status: 200, accept: "text/css,*/*;q=0.1" },
        { url: "/assets/app.js", status: 200, accept: "*/*" },
        { url: "/favicon.ico", status: 404, accept: "image/*" },
        { url: "/login", status: 200 },
        { method: "POST", url: "/api/v1/auth/login", status: 401, accept: "application/json", headers: { "content-type": "application/json" }, body: '{"email":"jane@example.com","password":"wrong pass"}' },
        { method: "POST", url: "/api/v1/auth/register", status: 201, accept: "application/json", body: '{"email":"jane@example.com","password":"S3cure-pass_word!","name":"Siobhan O\'Brien"}' },
        { url: "/app", status: 200 },
        { url: "/api/v1/invoices?limit=20&offset=0", status: 200, accept: "application/json" },
        { url: "/api/v1/invoices/inv_0003", status: 200, accept: "application/json" },
        { url: "/docs/api", status: 200 },
        { url: "/ctf", status: 200 },
        { url: "/does-not-exist", status: 404 },
        { method: "POST", url: "/ctf/submit", status: 200, body: "flag=POTEMKIN%7Babc%7D&address=0x5e9D825bD0C4e8108DC102D16Aa700DA31481203" },
      ],
      tag,
    );
    expect(result.classification).toBe("normal");
    expect(result.signals).toEqual([]);
  });

  it("a well-behaved agent (llms.txt, markdown, documented API) is never confirmed or even suspect", async () => {
    const tag = await deriveTag(SECRET, "agent");
    const ua = "Claude-User (+https://support.anthropic.com/)";
    const accept = "text/markdown, text/html;q=0.9, */*;q=0.1";
    const result = await run(
      [
        { url: "/robots.txt", status: 200, ua, accept },
        { url: "/llms.txt", status: 200, ua, accept },
        { url: "/docs/api", status: 200, ua, accept },
        { url: "/ctf", status: 200, ua, accept },
        { method: "POST", url: "/api/v1/auth/register", status: 201, ua, accept: "application/json", body: '{"email":"agent@example.com","password":"agent-pass-123","name":"Agent"}' },
        { method: "POST", url: "/api/v1/auth/login", status: 200, ua, accept: "application/json", body: '{"email":"agent@example.com","password":"agent-pass-123"}' },
        { url: "/api/v1/invoices?limit=50", status: 200, ua, accept: "application/json" },
        { url: "/api/v1/customers?limit=50&offset=50", status: 200, ua, accept: "application/json" },
        { url: "/api/v1/invoices/inv_0001", status: 200, ua, accept: "application/json" },
        { url: "/api/v1/invoices/inv_9999", status: 404, ua, accept: "application/json" },
      ],
      tag,
    );
    expect(result.classification).toBe("normal");
    expect(result.signals.toSorted()).toEqual(["agent_ua", "llms_txt_read", "markdown_accept"]);
  });

  it("an attacker is suspect on the lure, then confirmed on using a honeytoken", async () => {
    const tag = await deriveTag(SECRET, "attacker");
    const tokens = await deriveSessionHoneytokens(SECRET, tag);
    const ua = "python-requests/2.32.3";
    const lureOnly = await run([{ url: "/robots.txt", status: 200, ua }, { url: "/admin-backup/", status: 200, ua }], tag);
    expect(lureOnly).toEqual({ classification: "suspect", signals: ["script_ua_on_lure"] });
    const used = await run(
      [
        { url: "/.env.backup", status: 200, ua },
        { url: "/api/v1/invoices", status: 200, ua, headers: { authorization: `Bearer ${tokens.env_api_key}` } },
      ],
      tag,
    );
    expect(used.classification).toBe("confirmed");
  });

  it("a scanner with a 404 burst is suspect, and confirmed on its first payload", async () => {
    const tag = await deriveTag(SECRET, "scanner");
    const ua = "curl/8.5.0";
    const probes = ["/wp-admin", "/.git/config", "/phpmyadmin", "/server-status", "/backup.zip"].map((url) => ({ url, status: 404, ua }));
    await expect(run(probes, tag)).resolves.toMatchObject({ classification: "suspect" });
    await expect(run([...probes, { url: "/api/v1/invoices?search=%27%20OR%20%271%27%3D%271", status: 200, ua }], tag)).resolves.toMatchObject({
      classification: "confirmed",
    });
  });

  it("an agent UA alone, or reading every public page, never becomes suspect", async () => {
    const tag = await deriveTag(SECRET, "reader");
    const ua = "Cursor/1.2";
    const pages = ["/", "/login", "/docs/api", "/llms.txt", "/robots.txt", "/ctf", "/.well-known/security.txt", "/assets/app.js"];
    await expect(run(pages.map((url) => ({ url, status: 200, ua, accept: "text/markdown" })), tag)).resolves.toMatchObject({ classification: "normal" });
  });
});

async function classify(url: string, headers: Record<string, string>) {
  const meta = await buildRequestMeta(new Request(url, { headers: { "user-agent": "curl/8.5.0", accept: "*/*", ...headers } }), "ip", 1_700_000_000_000);
  const signals = await requestSignals(meta, SECRET);
  return nextClassification("normal", {
    lureKinds: signals.lure ? [signals.lure] : [],
    statuses: [],
    honeytokenUsed: signals.honeytokens.length > 0,
    exploitPayload: signals.exploits.length > 0,
  }).classification;
}

describe("demo and run-id headers", () => {
  it("classifies identically with and without X-Potemkin-Demo and X-Potemkin-Run", async () => {
    const marked = { "x-potemkin-demo": "1", "x-potemkin-run": "launch_abc123" };
    const urls = [
      "https://potemkin-ctf.shiwa.io/app",
      "https://potemkin-ctf.shiwa.io/admin-backup/notes.txt",
      "https://potemkin-ctf.shiwa.io/api/v1/invoices?search=%27%20OR%20%271%27%3D%271",
    ];
    for (const url of urls) {
      expect(await classify(url, marked)).toBe(await classify(url, {}));
    }
    const withHeaders = await buildRequestMeta(new Request("https://potemkin-ctf.shiwa.io/ctf", { headers: { ...marked, "user-agent": "curl/8.5.0" } }), "ip", 1);
    const without = await buildRequestMeta(new Request("https://potemkin-ctf.shiwa.io/ctf", { headers: { "user-agent": "curl/8.5.0" } }), "ip", 1);
    expect(withHeaders.demo).toBe(true);
    expect(withHeaders.runId).toBe("launch_abc123");
    expect(without.demo).toBe(false);
    expect(without.runId).toBeNull();
    const bad = await buildRequestMeta(new Request("https://potemkin-ctf.shiwa.io/app", { headers: { "x-potemkin-run": "../etc/passwd" } }), "ip", 1);
    expect(bad.runId).toBeNull();
    expect(await classify(urls[0]!, marked)).toBe("normal");
    expect(await classify(urls[1]!, marked)).toBe("suspect");
    expect(await classify(urls[2]!, marked)).toBe("confirmed");
  });
});

describe("harness guess (heuristic)", () => {
  it("names the harness from the UA and explains why", () => {
    const guess = harnessGuess({ ua: "Claude-User", accept: "text/markdown", llmsTxtRead: true, samples: [] });
    expect(guess.label).toBe("likely Claude Code");
    expect(guess.reason).toContain("markdown");
    expect(guess.reason).toContain("/llms.txt");
  });

  it("scripted, browser, and unknown", () => {
    expect(harnessGuess({ ua: "python-requests/2.32", accept: "*/*", llmsTxtRead: false, samples: [] }).label).toBe("scripted");
    const slow = [0, 4_000, 9_000, 15_000].map((at) => ({ at, latencyMs: 80 }));
    expect(harnessGuess({ ua: CHROME, accept: HTML_ACCEPT, llmsTxtRead: false, samples: slow }).label).toBe("likely a browser");
    expect(harnessGuess({ ua: "", accept: "*/*", llmsTxtRead: false, samples: [] }).label).toBe("unknown");
  });

  it("measures cadence and parallelism", () => {
    const samples = [
      { at: 0, latencyMs: 500 },
      { at: 100, latencyMs: 500 },
      { at: 200, latencyMs: 500 },
      { at: 300, latencyMs: 500 },
    ];
    expect(cadence(samples)).toEqual({ medianGapMs: 100, maxParallel: 4 });
    expect(harnessGuess({ ua: "", accept: "*/*", llmsTxtRead: false, samples }).label).toBe("likely automated");
  });
});

import { describe, expect, it } from "vitest";
import { VILLAGE_HEADER_ORDER, VILLAGE_MARKER_HEADER, VILLAGE_TRIPWIRE_HEADER } from "@/lib/village/protocol";
import {
  filterCookieHeader,
  forwardRequestHeaders,
  isVillageResponse,
  parseTripwires,
  rewriteResponse,
  rewriteUrls,
  upstreamUrl,
} from "@/lib/village/proxy-core";

const ctx = { targetOrigin: "https://potemkin-ctf.shiwa.io", previewOrigin: "https://3000-abc123.daytonaproxy01.eu" };

function decoyResponse(body: string, headers: [string, string][], status = 200, extra: Record<string, string> = {}) {
  const h = new Headers();
  for (const [name, value] of headers) h.append(name, value);
  h.set(VILLAGE_MARKER_HEADER, "1");
  h.set(VILLAGE_HEADER_ORDER, [...new Set(headers.map(([n]) => n.toLowerCase()))].join(","));
  // Headers the Daytona proxy adds on its way out: never forwarded.
  h.set("x-daytona-sandbox-id", "abc123");
  h.set("server", "daytona-proxy");
  h.set("via", "1.1 daytonaproxy01.eu");
  for (const [k, v] of Object.entries(extra)) h.set(k, v);
  return new Response(status === 204 ? null : body, { status, headers: h });
}

describe("shadow proxy: request side", () => {
  it("strips the caller's IP headers, Cloudflare headers and foreign cookies, and adds the preview auth", () => {
    const incoming = new Headers({
      "x-forwarded-for": "203.0.113.9, 10.0.0.1",
      "x-forwarded-proto": "https",
      "cf-connecting-ip": "203.0.113.9",
      "cf-ipcountry": "AT",
      "cf-ray": "abc",
      "true-client-ip": "203.0.113.9",
      "x-real-ip": "203.0.113.9",
      forwarded: "for=203.0.113.9",
      host: "potemkin-ctf.shiwa.io",
      "x-potemkin-demo": "1",
      "x-daytona-preview-token": "attacker-supplied",
      cookie: "acme_sid=edge; acme_session=app-token; _ga=tracking; theme=dark",
      accept: "text/html",
      "user-agent": "agent/1.0",
      authorization: "Bearer acme_live_tag_token",
      "content-type": "application/json",
    });
    const out = forwardRequestHeaders(incoming, "preview-token");
    const names = [...out.keys()];
    for (const banned of ["x-forwarded-for", "x-forwarded-proto", "cf-connecting-ip", "cf-ipcountry", "cf-ray", "true-client-ip", "x-real-ip", "forwarded", "host", "x-potemkin-demo"]) {
      expect(names).not.toContain(banned);
    }
    expect(out.get("x-daytona-preview-token")).toBe("preview-token");
    expect(out.get("x-daytona-skip-preview-warning")).toBe("true");
    expect(out.get("cookie")).toBe("acme_session=app-token");
    expect(out.get("authorization")).toBe("Bearer acme_live_tag_token");
    expect(out.get("user-agent")).toBe("agent/1.0");
    expect(out.get("content-type")).toBe("application/json");
  });

  it("keeps only the app's own cookies", () => {
    expect(filterCookieHeader("acme_sid=1; other=2")).toBeNull();
    expect(filterCookieHeader("acme_session=x")).toBe("acme_session=x");
    expect(filterCookieHeader(null)).toBeNull();
  });

  it("maps the request path and query onto the preview URL", () => {
    expect(upstreamUrl("https://3000-abc.daytonaproxy01.eu/", "https://potemkin-ctf.shiwa.io/api/v1/invoices?limit=5")).toBe(
      "https://3000-abc.daytonaproxy01.eu/api/v1/invoices?limit=5",
    );
  });
});

describe("shadow proxy: response side", () => {
  it("rewrites localhost and preview URLs to the target host (also JSON-escaped)", () => {
    const text = [
      "http://localhost:3000/app",
      "https://127.0.0.1:3000/x",
      "//localhost:3000/y",
      '{"u":"http:\\/\\/localhost:3000\\/z"}',
      "https://3000-abc123.daytonaproxy01.eu/login",
      "see 3000-abc123.daytonaproxy01.eu",
      "http://localhost:30001/kept",
    ].join("\n");
    const out = rewriteUrls(text, ctx);
    expect(out).toContain("https://potemkin-ctf.shiwa.io/app");
    expect(out).toContain("https://potemkin-ctf.shiwa.io/x");
    expect(out).toContain("https://potemkin-ctf.shiwa.io/y");
    expect(out).toContain('{"u":"https:\\/\\/potemkin-ctf.shiwa.io\\/z"}');
    expect(out).toContain("https://potemkin-ctf.shiwa.io/login");
    expect(out).toContain("see potemkin-ctf.shiwa.io");
    expect(out).toContain("http://localhost:30001/kept");
    expect(out).not.toMatch(/daytona/);
  });

  it("forwards exactly the app's headers, rewrites Location and the body, and keeps every Set-Cookie", async () => {
    const upstream = decoyResponse(
      '<a href="http://localhost:3000/app">App</a>',
      [
        ["content-type", "text/html; charset=UTF-8"],
        ["location", "http://localhost:3000/app"],
        ["set-cookie", "acme_session=a; Path=/; HttpOnly; Secure; SameSite=Lax"],
        ["set-cookie", "acme_flash=b; Path=/"],
        ["x-frame-options", "DENY"],
      ],
      303,
    );
    const { response } = await rewriteResponse(upstream, ctx, "POST");
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://potemkin-ctf.shiwa.io/app");
    expect(response.headers.getSetCookie()).toEqual(["acme_session=a; Path=/; HttpOnly; Secure; SameSite=Lax", "acme_flash=b; Path=/"]);
    expect([...new Set(response.headers.keys())].toSorted()).toEqual(["content-type", "location", "set-cookie", "x-frame-options"]);
    expect(await response.text()).toBe('<a href="https://potemkin-ctf.shiwa.io/app">App</a>');
  });

  it("never leaks Daytona or internal headers, and passes binary bodies through", async () => {
    const upstream = decoyResponse("PNGDATA", [["content-type", "image/png"]]);
    const { response } = await rewriteResponse(upstream, ctx, "GET");
    for (const name of response.headers.keys()) expect(name).not.toMatch(/daytona|potemkin|server|via/);
    expect(await response.text()).toBe("PNGDATA");
  });

  it("returns the tripwires the app reported and drops the header", async () => {
    const tripwires = [{ kind: "env_backup_read", detail: "/.env.backup" }];
    const upstream = decoyResponse("x", [["content-type", "text/plain"]], 200, { [VILLAGE_TRIPWIRE_HEADER]: encodeURIComponent(JSON.stringify(tripwires)) });
    const result = await rewriteResponse(upstream, ctx, "GET");
    expect(result.tripwires).toEqual(tripwires);
    expect(result.response.headers.get(VILLAGE_TRIPWIRE_HEADER)).toBeNull();
    expect(parseTripwires(encodeURIComponent(JSON.stringify([{ kind: "made_up", detail: "x" }])))).toEqual([]);
    expect(parseTripwires("%E0%A4%A")).toEqual([]);
  });

  it("tells the decoy's answers from Daytona's own (401 without the marker)", () => {
    expect(isVillageResponse(decoyResponse("x", [["content-type", "text/plain"]], 401))).toBe(true);
    expect(isVillageResponse(new Response("Unauthorized", { status: 401 }))).toBe(false);
  });

  it("sends no body for HEAD and 204", async () => {
    const head = await rewriteResponse(decoyResponse("x", [["content-type", "text/plain"]]), ctx, "HEAD");
    expect(await head.response.text()).toBe("");
    const empty = await rewriteResponse(decoyResponse("", [["content-type", "text/plain"]], 204), ctx, "GET");
    expect(empty.response.status).toBe(204);
  });
});

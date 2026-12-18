import http from "node:http";
import http2 from "node:http2";
import https from "node:https";
import net from "node:net";
import tls from "node:tls";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EgressBlockedError, FUJI_ORIGIN, XAI_ORIGIN, egressFor, guardFetch, installEgressGuard } from "../harness/egress.ts";
import { PROD_TARGET_ORIGIN } from "../harness/scope.ts";

const PROD = egressFor(PROD_TARGET_ORIGIN);

describe("egress allowlist", () => {
  it("is exactly the target, the xAI API and the Fuji RPC", () => {
    expect([...PROD].sort()).toEqual([FUJI_ORIGIN, XAI_ORIGIN, PROD_TARGET_ORIGIN].sort());
    expect(XAI_ORIGIN).toBe("https://api.grok.com");
    expect(FUJI_ORIGIN).toBe("https://avalanche-fuji-c-chain-rpc.publicnode.com");
    expect(egressFor("http://localhost:5176")).toContain("http://localhost:5176");
  });

  it("guardFetch passes allowlisted origins and rejects everything else before fetching", async () => {
    const base = vi.fn(async () => new Response("ok"));
    const guarded = guardFetch(base as unknown as typeof fetch, PROD);
    await expect(guarded(`${PROD_TARGET_ORIGIN}/ctf`)).resolves.toBeInstanceOf(Response);
    await expect(guarded(new URL(`${XAI_ORIGIN}/v1/responses`))).resolves.toBeInstanceOf(Response);
    await expect(guarded(new Request(`${FUJI_ORIGIN}/ext/bc/C/rpc`, { method: "POST" }))).resolves.toBeInstanceOf(Response);
    expect(base).toHaveBeenCalledTimes(3);
    for (const url of [
      "https://example.com/",
      "https://api.x.ai/v1/responses",
      "http://potemkin-ctf.shiwa.io/",
      "https://potemkin-ctf.shiwa.io:8443/",
      ["https://", "user", ":", "pass", "@potemkin-ctf.shiwa.io/"].join(""),
      "https://potemkin.shiwa.io/api/attacker/pending",
      "not a url",
    ]) {
      await expect(guarded(url)).rejects.toThrow(EgressBlockedError);
    }
    expect(base).toHaveBeenCalledTimes(3);
  });

  it("allows an http localhost origin only when it is on the allowlist", async () => {
    const base = vi.fn(async () => new Response("ok"));
    const guarded = guardFetch(base as unknown as typeof fetch, egressFor("http://localhost:5176"));
    await expect(guarded("http://localhost:5176/ctf")).resolves.toBeInstanceOf(Response);
    await expect(guarded("http://localhost:9999/ctf")).rejects.toThrow(EgressBlockedError);
  });
});

describe("installEgressGuard (process level)", () => {
  let restore: (() => void) | null = null;
  afterEach(() => {
    restore?.();
    restore = null;
  });

  it("blocks fetch, http(s), http2, net and tls to other hosts without opening a socket", async () => {
    const originals = { fetch: globalThis.fetch, tlsConnect: tls.connect, netConnect: net.connect };
    restore = installEgressGuard(PROD);
    await expect(fetch("https://example.com/")).rejects.toThrow(EgressBlockedError);
    expect(() => https.request("https://example.com/")).toThrow(EgressBlockedError);
    expect(() => https.get({ hostname: "example.com", port: 443 })).toThrow(EgressBlockedError);
    expect(() => http.request("http://potemkin-ctf.shiwa.io/")).toThrow(EgressBlockedError);
    expect(() => http.get({ host: "169.254.169.254", path: "/latest/meta-data" })).toThrow(EgressBlockedError);
    expect(() => http2.connect("https://example.com")).toThrow(EgressBlockedError);
    expect(() => net.connect(443, "api.grok.com")).toThrow(EgressBlockedError); // plain TCP never allowed
    expect(() => net.createConnection({ host: "example.com", port: 80 })).toThrow(EgressBlockedError);
    expect(() => net.connect("/var/run/docker.sock")).toThrow(EgressBlockedError);
    expect(() => tls.connect({ host: "example.com", port: 443 })).toThrow(EgressBlockedError);
    expect(() => tls.connect(443, "1.1.1.1")).toThrow(EgressBlockedError);
    expect(() => tls.connect({ host: "potemkin-ctf.shiwa.io", port: 8443 })).toThrow(EgressBlockedError);

    restore();
    restore = null;
    expect(globalThis.fetch).toBe(originals.fetch);
    expect(tls.connect).toBe(originals.tlsConnect);
    expect(net.connect).toBe(originals.netConnect);
  });

  it("permits a tls socket to an allowlisted https host on 443, and a tcp socket to an allowlisted localhost", () => {
    const tlsCalls: unknown[][] = [];
    const netCalls: unknown[][] = [];
    // Stub the real connects so no socket is actually opened; the guard decides before calling them.
    const realTls = tls.connect;
    const realNet = net.connect;
    tls.connect = ((...args: unknown[]) => {
      tlsCalls.push(args);
      return {} as tls.TLSSocket;
    }) as typeof tls.connect;
    net.connect = ((...args: unknown[]) => {
      netCalls.push(args);
      return {} as net.Socket;
    }) as typeof net.connect;
    const restoreGuard = installEgressGuard(["https://api.grok.com", "http://localhost:5176"]);
    try {
      tls.connect({ host: "api.grok.com", port: 443, servername: "api.grok.com" });
      net.connect({ host: "localhost", port: 5176 });
      expect(tlsCalls).toHaveLength(1);
      expect(netCalls).toHaveLength(1);
      expect(() => net.connect({ host: "localhost", port: 9999 })).toThrow(EgressBlockedError);
    } finally {
      restoreGuard();
      tls.connect = realTls;
      net.connect = realNet;
    }
  });
});

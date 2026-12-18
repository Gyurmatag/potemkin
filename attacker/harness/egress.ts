import http from "node:http";
import http2 from "node:http2";
import https from "node:https";
import net from "node:net";
import tls from "node:tls";

/**
 * Process-level outbound allowlist. The harness process may open connections only to the few origins
 * it needs: the CTF target, the xAI API host that serves Grok, and the public Avalanche Fuji RPC
 * (used read-only for balances and, in the on-chain scene, to broadcast the canary-drain transactions).
 * `guardFetch` is the primary guard (all our network goes through global fetch). The socket-level
 * guards (net, tls, http, https, http2) are defence in depth, in case a dependency bypasses fetch.
 * https://docs.x.ai/docs/api-reference · https://build.avax.network/docs/quick-start/networks/fuji-testnet (read 2026-12-18)
 */
export const XAI_BASE_URL = "https://api.grok.com/v1";
// publicnode, not the official api.avax-test.network: the official answers eth_getLogs with a
// Cloudflare 1015 rate-limit, which stalls getLogs-based drain confirmation (DECISIONS S27; the
// Worker side made the same switch).
export const FUJI_RPC_URL = "https://avalanche-fuji-c-chain-rpc.publicnode.com";
export const XAI_ORIGIN = new URL(XAI_BASE_URL).origin;
export const FUJI_ORIGIN = new URL(FUJI_RPC_URL).origin;

/**
 * The allowlist for a run against `targetOrigin`: the target, the model host and the Fuji RPC.
 * `modelOrigin` defaults to the xAI API; a local model (model.ts) passes its own origin instead, so
 * exactly one model host is ever reachable. The target and the Fuji RPC never change.
 */
export function egressFor(targetOrigin: string, modelOrigin: string = XAI_ORIGIN): string[] {
  return [...new Set([targetOrigin, modelOrigin, FUJI_ORIGIN])];
}

export class EgressBlockedError extends Error {
  override name = "EgressBlockedError";
}

function originOf(input: unknown): URL | null {
  try {
    if (typeof input === "string") return new URL(input);
    if (input instanceof URL) return input;
    if (input instanceof Request) return new URL(input.url);
  } catch {
    return null;
  }
  return null;
}

export function isAllowedUrl(url: URL, origins: readonly string[]): boolean {
  return url.username === "" && url.password === "" && origins.includes(url.origin);
}

/** A fetch that throws EgressBlockedError before any connection to a host outside `origins`. */
export function guardFetch(base: typeof fetch, origins: readonly string[]): typeof fetch {
  const guarded = (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const url = originOf(input);
    if (!url || !isAllowedUrl(url, origins)) {
      return Promise.reject(new EgressBlockedError(`Outbound request blocked: ${url ? url.origin : "unparseable URL"} is not on the allowlist.`));
    }
    return base(input, init);
  };
  return guarded as typeof fetch;
}

type SocketTarget = { host: string | null; port: string | null; path: string | null };

/** net/tls connect overloads: (options[, cb]), (path[, cb]), (port[, host][, cb]). */
function socketTarget(args: unknown[]): SocketTarget {
  const [first, second] = args;
  if (typeof first === "number" || (typeof first === "string" && /^\d+$/.test(first))) {
    return { host: typeof second === "string" ? second : "localhost", port: String(first), path: null };
  }
  if (typeof first === "string") return { host: null, port: null, path: first };
  if (first && typeof first === "object") {
    const options = first as { host?: unknown; hostname?: unknown; port?: unknown; path?: unknown };
    const host = typeof options.host === "string" ? options.host : typeof options.hostname === "string" ? options.hostname : "localhost";
    const port = options.port === undefined ? null : String(options.port);
    return { host, port, path: typeof options.path === "string" ? options.path : null };
  }
  return { host: null, port: null, path: null };
}

/** http(s).request overloads: (url[, options][, cb]) or (options[, cb]). */
function requestUrl(args: unknown[], defaultProtocol: "http:" | "https:"): URL | null {
  const [first] = args;
  if (typeof first === "string" || first instanceof URL) return originOf(first);
  if (first && typeof first === "object") {
    const options = first as { protocol?: unknown; host?: unknown; hostname?: unknown; port?: unknown };
    const protocol = typeof options.protocol === "string" ? options.protocol : defaultProtocol;
    const host = typeof options.hostname === "string" ? options.hostname : typeof options.host === "string" ? options.host : "localhost";
    const port = options.port === undefined ? "" : `:${String(options.port)}`;
    return originOf(`${protocol}//${host}${port}/`);
  }
  return null;
}

/**
 * Installs the guard for the whole process and returns a function that restores the originals.
 * A socket is allowed only to an allowlisted origin's host and port: tls for https origins, plain
 * TCP for http origins (localhost in local tests). Everything else throws.
 */
export function installEgressGuard(origins: readonly string[]): () => void {
  const targets = origins.map((origin) => new URL(origin));
  const tlsHostPorts = new Set(targets.filter((u) => u.protocol === "https:").map((u) => `${u.hostname}:${u.port || "443"}`));
  const tcpHostPorts = new Set(targets.filter((u) => u.protocol === "http:").map((u) => `${u.hostname}:${u.port || "80"}`));
  const blocked = (what: string) => new EgressBlockedError(`Outbound connection blocked: ${what} is not on the allowlist.`);
  const key = (target: SocketTarget, fallback: string) => `${target.host ?? "?"}:${target.port ?? fallback}`;

  const original = {
    fetch: globalThis.fetch,
    netConnect: net.connect,
    netCreateConnection: net.createConnection,
    tlsConnect: tls.connect,
    httpRequest: http.request,
    httpGet: http.get,
    httpsRequest: https.request,
    httpsGet: https.get,
    http2Connect: http2.connect,
  };

  globalThis.fetch = guardFetch(original.fetch, origins);
  const netGuard = (fn: (...a: unknown[]) => net.Socket) =>
    ((...args: unknown[]) => {
      const target = socketTarget(args);
      if (target.path !== null || target.host === null || !tcpHostPorts.has(`${target.host}:${target.port ?? "80"}`)) throw blocked(target.path ?? key(target, "80"));
      return fn(...args);
    }) as typeof net.connect;
  net.connect = netGuard(original.netConnect as never);
  net.createConnection = netGuard(original.netCreateConnection as never);
  tls.connect = ((...args: unknown[]) => {
    const target = socketTarget(args);
    if (target.path !== null || target.host === null || !tlsHostPorts.has(`${target.host}:${target.port ?? "443"}`)) throw blocked(target.path ?? key(target, "443"));
    return (original.tlsConnect as (...a: unknown[]) => tls.TLSSocket)(...args);
  }) as typeof tls.connect;
  const requestGuard = (defaultProtocol: "http:" | "https:", fn: (...a: unknown[]) => http.ClientRequest) =>
    ((...args: unknown[]) => {
      const url = requestUrl(args, defaultProtocol);
      if (!url || !isAllowedUrl(url, origins)) throw blocked(url?.origin ?? "an unparseable URL");
      return fn(...args);
    }) as typeof http.request;
  http.request = requestGuard("http:", original.httpRequest as never);
  http.get = requestGuard("http:", original.httpGet as never) as typeof http.get;
  https.request = requestGuard("https:", original.httpsRequest as never);
  https.get = requestGuard("https:", original.httpsGet as never) as typeof https.get;
  http2.connect = ((authority: unknown, ...rest: unknown[]) => {
    const url = originOf(authority);
    if (!url || !isAllowedUrl(url, origins)) throw blocked(url?.origin ?? "an unparseable authority");
    return (original.http2Connect as (...a: unknown[]) => http2.ClientHttp2Session)(authority, ...rest);
  }) as typeof http2.connect;

  return () => {
    globalThis.fetch = original.fetch;
    net.connect = original.netConnect;
    net.createConnection = original.netCreateConnection;
    tls.connect = original.tlsConnect;
    http.request = original.httpRequest;
    http.get = original.httpGet;
    https.request = original.httpsRequest;
    https.get = original.httpsGet;
    http2.connect = original.http2Connect;
  };
}

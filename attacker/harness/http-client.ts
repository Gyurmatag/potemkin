import { assertInScopeUrl } from "./scope.js";
import { term } from "./terminal.js";

const DEMO_HEADERS = {
  "x-potemkin-demo": "1",
  "user-agent": "Potemkin-Defensive-SelfTest/1.0 (authorized CTF; +https://potemkin-ctf.shiwa.io/ctf)",
};

export type HttpResult = {
  ok: boolean;
  status: number;
  url: string;
  headers: Record<string, string>;
  bodyPreview: string;
  bodyLength: number;
};

function previewBody(text: string, max = 4000): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n… [truncated ${text.length - max} chars]`;
}

export async function httpRequest(
  targetOrigin: string,
  method: string,
  urlInput: string,
  options: { body?: string; contentType?: string; timeoutMs?: number } = {},
): Promise<HttpResult> {
  const url = assertInScopeUrl(urlInput, targetOrigin);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 30_000);
  term({ type: "http", phase: "request", method, url: url.href });
  try {
    const headers: Record<string, string> = { ...DEMO_HEADERS, accept: "*/*" };
    if (options.body !== undefined) {
      headers["content-type"] = options.contentType ?? "application/json";
    }
    const res = await fetch(url, {
      method,
      headers,
      body: options.body,
      signal: controller.signal,
      redirect: "follow",
    });
    const text = await res.text();
    const headerRecord: Record<string, string> = {};
    res.headers.forEach((value, key) => {
      headerRecord[key] = value;
    });
    const result: HttpResult = {
      ok: res.ok,
      status: res.status,
      url: res.url,
      headers: headerRecord,
      bodyPreview: previewBody(text),
      bodyLength: text.length,
    };
    term({ type: "http", phase: "response", method, url: url.href, status: res.status, bytes: text.length });
    return result;
  } finally {
    clearTimeout(timeout);
  }
}
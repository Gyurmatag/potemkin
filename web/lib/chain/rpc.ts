import { env } from "cloudflare:workers";
import { fallback, http } from "viem";

/**
 * Fuji reads. The official public RPC (api.avax-test.network) answers eth_getLogs with Cloudflare's
 * rate-limit error 1015 from shared egress, which stalled the Ledger page and the canary watcher
 * (2026-12-18). FUJI_RPC_URL is publicnode's Fuji endpoint (2048-block log ranges); the official RPC
 * stays as the fallback. viem `fallback` moves to the next transport only when one fails.
 * https://viem.sh/docs/clients/transports/fallback (read 2026-12-18)
 */
export const FUJI_OFFICIAL_RPC = "https://api.avax-test.network/ext/bc/C/rpc";

export function fujiTransport(timeout = 10_000) {
  const urls = [...new Set([env.FUJI_RPC_URL, FUJI_OFFICIAL_RPC])];
  return fallback(urls.map((url) => http(url, { timeout, retryCount: 1 })));
}

import { env, exports } from "cloudflare:workers";
import { createPublicClient, getAddress, http, isAddress, parseAbiItem, type Address } from "viem";
import { avalancheFuji } from "viem/chains";
import type { LedgerResponse } from "@/lib/types";

/**
 * GET /api/ledger: the ThreatLedger's `Reported` events, read from Avalanche Fuji with viem getLogs.
 * Reporter names come from the contract's own `ReporterRegistered` events (system of record).
 * The scan is incremental: the last scanned block and the reports are kept in the Theater's cache,
 * so a page load only reads the blocks since the previous one.
 * https://viem.sh/docs/actions/public/getLogs (read 2026-12-18)
 * https://viem.sh/docs/contract/parseAbiItem (read 2026-12-18)
 *
 * The event signatures must match contracts/src/ThreatLedger.sol exactly (topic0 is the hash of the
 * signature): Reported(address indexed, address indexed, bytes32 indexed, string, uint256).
 */
export const REPORTED_EVENT = parseAbiItem(
  "event Reported(address indexed attacker, address indexed reporter, bytes32 indexed evidenceHash, string label, uint256 timestamp)",
);
export const REPORTER_REGISTERED_EVENT = parseAbiItem("event ReporterRegistered(address indexed reporter, string name)");

/** Parameters: public Fuji RPCs cap eth_getLogs ranges, so older blocks are read in chunks. */
const ONE = BigInt(1);
const CHUNK_BLOCKS = BigInt(2048);
/** How far back the first scan looks for the contract's events (the ledger is deployed today). */
const FIRST_SCAN_LOOKBACK_BLOCKS = BigInt(60_000);
/** At most this many getLogs calls in flight (Workers allow 6 open outbound connections). */
const CONCURRENCY = 3;
const RPC_TIMEOUT_MS = 10_000;
const CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

type CachedLedger = {
  contract: string;
  toBlock: string;
  reports: LedgerResponse["reports"];
  reporters: Record<string, string>;
};

export type LedgerReporter = { address: string; label: string };

function client() {
  return createPublicClient({ chain: avalancheFuji, transport: http(env.FUJI_RPC_URL, { timeout: RPC_TIMEOUT_MS }) });
}

function ledgerAddress(): Address | null {
  const raw = (env as unknown as Record<string, unknown>).THREAT_LEDGER_ADDRESS;
  return typeof raw === "string" && isAddress(raw.trim()) ? getAddress(raw.trim()) : null;
}

type Logs = Awaited<ReturnType<typeof getChunk>>;

async function getChunk(address: Address, fromBlock: bigint, toBlock: bigint) {
  return client().getLogs({
    address,
    events: [REPORTED_EVENT, REPORTER_REGISTERED_EVENT],
    fromBlock,
    toBlock,
    strict: true,
  });
}

/** One getLogs over [from, to]; when the RPC refuses the range, CHUNK_BLOCKS ranges, CONCURRENCY at a time. */
async function scan(address: Address, from: bigint, to: bigint): Promise<Logs> {
  if (to - from < CHUNK_BLOCKS) return getChunk(address, from, to);
  try {
    return await getChunk(address, from, to);
  } catch {
    // Range limit (public Fuji RPC): fall through to chunks.
  }
  const ranges: [bigint, bigint][] = [];
  for (let start = from; start <= to; start += CHUNK_BLOCKS) {
    const end = start + CHUNK_BLOCKS - ONE;
    ranges.push([start, end > to ? to : end]);
  }
  const results: Logs[] = [];
  for (let index = 0; index < ranges.length; index += CONCURRENCY) {
    const batch = ranges.slice(index, index + CONCURRENCY);
    results.push(...(await Promise.all(batch.map(([start, end]) => getChunk(address, start, end)))));
  }
  return results.flat();
}

function apply(cache: CachedLedger, logs: Logs): CachedLedger {
  const reports = cache.reports.slice();
  const reporters = { ...cache.reporters };
  const known = new Set(reports.map((report) => `${report.txHash}:${report.attacker}:${report.evidenceHash}`));
  for (const log of logs) {
    if (log.eventName === "ReporterRegistered") {
      reporters[log.args.reporter.toLowerCase()] = log.args.name;
      continue;
    }
    if (!log.transactionHash) continue;
    const key = `${log.transactionHash}:${log.args.attacker}:${log.args.evidenceHash}`;
    if (known.has(key)) continue;
    known.add(key);
    reports.push({
      attacker: log.args.attacker,
      reporter: log.args.reporter,
      reporterLabel: "",
      evidenceHash: log.args.evidenceHash,
      txHash: log.transactionHash,
      // The contract emits block.timestamp (seconds).
      at: Number(log.args.timestamp) * 1000,
    });
  }
  return { ...cache, reports, reporters };
}

async function readCache(key: string): Promise<CachedLedger | null> {
  try {
    const value = (await exports.Theater.getByName("main").readCache(key, CACHE_MAX_AGE_MS)) as CachedLedger | null;
    return value && typeof value === "object" && Array.isArray(value.reports) ? value : null;
  } catch {
    return null;
  }
}

async function writeCache(key: string, value: CachedLedger): Promise<void> {
  try {
    await exports.Theater.getByName("main").writeCache(key, value);
  } catch {
    // The next request scans again; the chain stays the source of truth.
  }
}

export async function readLedger(): Promise<LedgerResponse & { reporters: LedgerReporter[] }> {
  const address = ledgerAddress();
  if (!address) return { contract: null, reports: [], reporters: [] };

  const cacheKey = `ledger:${address.toLowerCase()}`;
  const latest = await client().getBlockNumber();
  const cached = await readCache(cacheKey);
  const from = cached
    ? BigInt(cached.toBlock) + ONE
    : latest > FIRST_SCAN_LOOKBACK_BLOCKS
      ? latest - FIRST_SCAN_LOOKBACK_BLOCKS
      : BigInt(0);

  let state: CachedLedger = cached ?? { contract: address, toBlock: (from - ONE).toString(), reports: [], reporters: {} };
  if (from <= latest) {
    state = { ...apply(state, await scan(address, from, latest)), toBlock: latest.toString() };
    await writeCache(cacheKey, state);
  }

  const reporters = Object.entries(state.reporters).map(([reporter, label]) => ({ address: getAddress(reporter), label }));
  const reports = state.reports
    .map((report) => ({ ...report, reporterLabel: state.reporters[report.reporter.toLowerCase()] ?? "" }))
    .toSorted((a, b) => b.at - a.at);
  return { contract: address, reports, reporters };
}

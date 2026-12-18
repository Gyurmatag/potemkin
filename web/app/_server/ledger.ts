import { env, exports } from "cloudflare:workers";
import { createPublicClient, getAddress, isAddress, parseAbiItem, type Address } from "viem";
import { avalancheFuji } from "viem/chains";
import type { LedgerResponse } from "@/lib/types";
import { fujiTransport } from "@/lib/chain/rpc";

/**
 * GET /api/ledger: the ThreatLedger's `Reported` events, read from Avalanche Fuji with viem getLogs.
 * Reporter names come from the contract's own `ReporterRegistered` events (system of record).
 * The scan is incremental: the last scanned block and the reports are kept in the Theater's cache,
 * so a page load only reads the blocks since the previous one.
 * https://viem.sh/docs/actions/public/getLogs (read 2026-12-18: `events`, `strict`, `blockRange` paging)
 * https://viem.sh/docs/contract/parseAbiItem (read 2026-12-18)
 *
 * The event signatures must match contracts/src/ThreatLedger.sol exactly (topic0 is the hash of the
 * signature): Reported(address indexed, address indexed, bytes32 indexed, string, uint256).
 */
export const REPORTED_EVENT = parseAbiItem(
  "event Reported(address indexed attacker, address indexed reporter, bytes32 indexed evidenceHash, string label, uint256 timestamp)",
);
export const REPORTER_REGISTERED_EVENT = parseAbiItem("event ReporterRegistered(address indexed reporter, string name)");

/**
 * Parameters. RPC providers cap eth_getLogs ranges, so viem pages the scan (`blockRange`) and halves a
 * page the RPC rejects. The first scan looks this far back for the contract's events (deployed today).
 */
const ONE = BigInt(1);
const PAGE_BLOCKS = BigInt(2048);
const FIRST_SCAN_LOOKBACK_BLOCKS = BigInt(60_000);
/**
 * Where each known ThreatLedger was deployed (contracts/broadcast/Deploy.s.sol/43113/run-latest.json).
 * The first scan starts there instead of 60k blocks back: about 5 RPC pages instead of 30, which keeps
 * the first read inside the request's time and lets the cache take over.
 */
const DEPLOY_BLOCKS: Record<string, bigint> = {
  "0x9bdd9d5b5878a140eca6bc6717e0c3a1f961718e": BigInt(62_876_232),
};
const RPC_TIMEOUT_MS = 10_000;
const CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** A report as the contract emits it: LedgerResponse's fields plus the event's public `label`. */
export type LedgerReport = LedgerResponse["reports"][number] & { label: string };

type CachedLedger = {
  contract: string;
  toBlock: string;
  reports: LedgerReport[];
  reporters: Record<string, string>;
};

export type LedgerReporter = { address: string; label: string };

function client() {
  return createPublicClient({ chain: avalancheFuji, transport: fujiTransport(RPC_TIMEOUT_MS) });
}

function ledgerAddress(): Address | null {
  const raw = (env as unknown as Record<string, unknown>).THREAT_LEDGER_ADDRESS;
  return typeof raw === "string" && isAddress(raw.trim()) ? getAddress(raw.trim()) : null;
}

type Logs = Awaited<ReturnType<typeof scan>>;

/** Logs of [from, to] in pages of at most PAGE_BLOCKS blocks (viem iterateLogs under the hood). */
async function scan(address: Address, fromBlock: bigint, toBlock: bigint) {
  return client().getLogs({
    address,
    events: [REPORTED_EVENT, REPORTER_REGISTERED_EVENT],
    fromBlock,
    toBlock,
    blockRange: PAGE_BLOCKS,
    strict: true,
  });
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
      label: log.args.label,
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

export async function readLedger(): Promise<{ contract: string | null; reports: LedgerReport[]; reporters: LedgerReporter[] }> {
  const address = ledgerAddress();
  if (!address) return { contract: null, reports: [], reporters: [] };

  const cacheKey = `ledger:${address.toLowerCase()}`;
  const latest = await client().getBlockNumber();
  const cached = await readCache(cacheKey);
  const deployed = DEPLOY_BLOCKS[address.toLowerCase()];
  const from = cached
    ? BigInt(cached.toBlock) + ONE
    : deployed !== undefined
      ? deployed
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

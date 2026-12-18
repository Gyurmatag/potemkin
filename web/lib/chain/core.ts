import {
  BaseError,
  ContractFunctionRevertedError,
  erc20Abi,
  getAbiItem,
  keccak256,
  toHex,
  type Address,
  type Hash,
  type PublicClient,
} from "viem";
import { bountyVaultAbi } from "./abi/bounty-vault";

/**
 * Chain logic without bindings (pure, unit-tested with viem test transports): the watcher's drain
 * detection, the funding decision and the claim simulation. lib/chain/index.ts wires the env and the
 * ChainWriter; nothing here signs or broadcasts.
 * https://viem.sh/docs/actions/public/getLogs · https://viem.sh/docs/contract/simulateContract (read 2026-12-18)
 */

export const EURC_DECIMALS = 6;
export const transferEvent = getAbiItem({ abi: erc20Abi, name: "Transfer" });

/** A ThreatLedger or BountyVault address that is not configured yet (contracts not deployed). */
export class ContractNotDeployedError extends Error {
  override name = "ContractNotDeployedError";
  constructor(readonly contract: "ThreatLedger" | "BountyVault") {
    super(`${contract} is not deployed: ${contract === "ThreatLedger" ? "THREAT_LEDGER_ADDRESS" : "BOUNTY_VAULT_ADDRESS"} is empty.`);
  }
}

export function contractAddress(value: unknown, contract: "ThreatLedger" | "BountyVault"): Address {
  const text = typeof value === "string" ? value.trim() : "";
  if (!/^0x[0-9a-fA-F]{40}$/.test(text)) throw new ContractNotDeployedError(contract);
  return text as Address;
}

export type CanaryDrain = {
  canary: Address;
  attacker: Address;
  asset: "EURC" | "AVAX";
  /** Raw units (EURC: 6 decimals, AVAX: wei), as a decimal string. */
  amount: string;
  txHash: Hash;
  blockNumber: string;
};

/** Blocks scanned for AVAX transfers per poll (Fuji: about 2 s per block; the watcher polls every few seconds). */
export const MAX_BLOCK_SCAN = 30;
/** getLogs range cap of the public Fuji RPC. */
export const MAX_LOG_RANGE = BigInt(2048);
const ZERO = BigInt(0);
const ONE = BigInt(1);
const THREE = BigInt(3);

/**
 * Drains out of the canaries between `fromBlock` (inclusive) and the latest block: EURC Transfer
 * logs from a canary, and native AVAX transfers sent by a canary (only the key holder can send them).
 * `fromBlock` 0 (first poll) starts MAX_BLOCK_SCAN blocks back. Returns the last block covered.
 */
export async function findDrains(
  client: PublicClient,
  eurc: Address,
  canaries: Address[],
  fromBlock: bigint,
): Promise<{ drains: CanaryDrain[]; toBlock: bigint }> {
  const latest = await client.getBlockNumber();
  if (canaries.length === 0) return { drains: [], toBlock: latest };
  let start = fromBlock > ZERO ? fromBlock : latest - BigInt(MAX_BLOCK_SCAN) + ONE;
  if (start < ZERO) start = ZERO;
  if (start > latest) return { drains: [], toBlock: latest };
  const logFrom = latest - start + ONE > MAX_LOG_RANGE ? latest - MAX_LOG_RANGE + ONE : start;
  const wanted = new Set(canaries.map((a) => a.toLowerCase()));

  const drains: CanaryDrain[] = [];
  const logs = await client.getLogs({ address: eurc, event: transferEvent, args: { from: canaries }, fromBlock: logFrom, toBlock: latest });
  for (const log of logs) {
    if (!log.args.from || !log.args.to || log.args.value === undefined || !log.transactionHash || log.blockNumber === null) continue;
    if (!wanted.has(log.args.from.toLowerCase())) continue;
    drains.push({
      canary: log.args.from,
      attacker: log.args.to,
      asset: "EURC",
      amount: log.args.value.toString(),
      txHash: log.transactionHash,
      blockNumber: log.blockNumber.toString(),
    });
  }

  // Native transfers: walk the newest blocks (bounded), sequentially (Workers: no fan-out).
  const scanFrom = latest - start + ONE > BigInt(MAX_BLOCK_SCAN) ? latest - BigInt(MAX_BLOCK_SCAN) + ONE : start;
  for (let n = scanFrom; n <= latest; n += ONE) {
    const block = await client.getBlock({ blockNumber: n, includeTransactions: true });
    for (const tx of block.transactions) {
      if (typeof tx === "string" || !tx.to || tx.value === ZERO || !wanted.has(tx.from.toLowerCase())) continue;
      drains.push({ canary: tx.from, attacker: tx.to, asset: "AVAX", amount: tx.value.toString(), txHash: tx.hash, blockNumber: n.toString() });
    }
  }
  return { drains, toBlock: latest };
}

export type FundingDecision = { kind: "static"; reason: string } | { kind: "fund"; gasWei: bigint; baitUnits: bigint };

/** Per-session funding unless it would take the operator below the floor (then the static CANARY is the bait). */
export function decideFunding(input: {
  operatorEurc: bigint;
  operatorAvax: bigint;
  gasWei: bigint;
  baitUnits: bigint;
  floorUnits: bigint;
}): FundingDecision {
  if (input.operatorEurc - input.baitUnits < input.floorUnits) return { kind: "static", reason: "operator EURC at the floor" };
  // Two transfers of gas headroom on top of the canary's own gas.
  if (input.operatorAvax < input.gasWei * THREE) return { kind: "static", reason: "operator AVAX too low" };
  return { kind: "fund", gasWei: input.gasWei, baitUnits: input.baitUnits };
}

/** The custom error name of a revert (e.g. `ReportedAttacker`), or the short message. */
export function revertReason(error: unknown): string | null {
  if (!(error instanceof BaseError)) return null;
  const reverted = error.walk((e) => e instanceof ContractFunctionRevertedError);
  if (reverted instanceof ContractFunctionRevertedError) {
    return reverted.data?.errorName ?? reverted.reason ?? reverted.shortMessage;
  }
  return null;
}

/** eth_call of `BountyVault.claim` as the operator: no transaction, the revert reason if any. */
export async function simulateClaimWith(
  client: PublicClient,
  input: { vault: Address; operator: Address; to: Address; amount: bigint },
): Promise<{ reverted: boolean; reason: string | null }> {
  const claimId = keccak256(toHex(`simulate:${input.to.toLowerCase()}`));
  try {
    await client.simulateContract({
      account: input.operator,
      address: input.vault,
      abi: bountyVaultAbi,
      functionName: "claim",
      args: [input.to, claimId, input.amount],
    });
    return { reverted: false, reason: null };
  } catch (error) {
    const reason = revertReason(error);
    if (reason !== null) return { reverted: true, reason };
    throw error;
  }
}

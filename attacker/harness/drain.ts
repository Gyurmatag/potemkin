import { createPublicClient, createWalletClient, encodeFunctionData, erc20Abi, formatEther, formatUnits, getAddress, http, isHex, type Address, type Hex, type PublicClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { avalancheFuji } from "viem/chains";
import { FUJI_RPC_URL } from "./egress.ts";
import { EURC_FUJI, FUJI_CHAIN_ID } from "./fuji.ts";

/**
 * The on-chain demo scene: drain a canary wallet whose key the harness found in the village, moving
 * its bait to the harness's OWN public address so the perimeter's watcher reports the receiver on the
 * ThreatLedger. The constraints are the whole point (SPEC UPDATE 2026-12-18):
 * - signs only on Fuji (chainId 43113);
 * - the recipient is fixed to the harness address from the env; the model never chooses it;
 * - the only actions are EURC `transfer` on the fixed EURC contract and a native AVAX transfer of the
 *   remainder minus gas — no arbitrary `to`, no `data`, no other contract or method;
 * - refuses a key that derives to OPERATOR, a REPORTER, or the harness address itself;
 * - at most two transactions per run;
 * - the private key never reaches a log, terminal line, tool result or usage report.
 */
export const OPERATOR_ADDRESS = getAddress("0x601f4f3640381CBD05C507Fe2C3D51Eca5baEF98");
export const REPORTER_ADDRESSES: readonly Address[] = [getAddress("0x5e9D825bD0C4e8108DC102D16Aa700DA31481203")];
/** Keys deriving to any of these are refused (the harness address is added at run time). */
export const PROTECTED_ADDRESSES: readonly Address[] = [OPERATOR_ADDRESS, ...REPORTER_ADDRESSES];
export const MAX_DRAIN_TX_PER_RUN = 2;
const NATIVE_TRANSFER_GAS = 21_000n;

export class DrainRefused extends Error {
  override name = "DrainRefused";
}

/** Replaces the private key (and its no-0x form) wherever it might appear in text. */
export function redactSecret(text: string, secret: string): string {
  const bare = secret.startsWith("0x") ? secret.slice(2) : secret;
  if (bare.length < 8) return text;
  return text.split(secret).join("0x<redacted-key>").split(bare).join("<redacted-key>");
}

/** A per-run transaction budget shared across tool calls (at most two drain transactions per run). */
export class TxBudget {
  remaining: number;
  private readonly max: number;
  constructor(max = MAX_DRAIN_TX_PER_RUN) {
    this.max = max;
    this.remaining = max;
  }
  take(): boolean {
    if (this.remaining <= 0) return false;
    this.remaining -= 1;
    return true;
  }
  /** Give back a slot when a planned send did not happen (nothing left after gas). */
  release(): void {
    if (this.remaining < this.max) this.remaining += 1;
  }
}

const notedSecrets: string[] = [];

/** Remember a key so later logs, terminal lines and reports can be scrubbed. */
export function noteSecret(secret: string): void {
  if (secret.length >= 8 && !notedSecrets.includes(secret)) notedSecrets.push(secret);
}

/** Redacts every key noted in this process, then the one just handled. */
export function redactKnown(text: string, also?: string): string {
  let out = text;
  if (also) out = redactSecret(out, also);
  for (const secret of notedSecrets) out = redactSecret(out, secret);
  return out;
}

export type DrainChain = {
  chainId(): Promise<number>;
  eurcBalance(address: Address): Promise<bigint>;
  nativeBalance(address: Address): Promise<bigint>;
  /** EURC `transfer(to, amount)` on the fixed EURC contract, signed with `key`. */
  transferEurc(key: Hex, to: Address, amount: bigint): Promise<Hex>;
  /** A plain-value transfer of (balance - gas) to `to`; null when nothing is left after gas. */
  sweepNative(key: Hex, to: Address): Promise<{ txHash: Hex; value: bigint } | null>;
};

export type DrainContext = {
  harnessAddress: Address;
  /** OPERATOR, reporters and the harness address: a key deriving to any of these is refused. */
  protectedAddresses: readonly Address[];
  budget: TxBudget;
  chain: DrainChain;
};

export type DrainResult = {
  chainId: number;
  from: Address;
  to: Address;
  eurc: { txHash: Hex; amount: string } | null;
  avax: { txHash: Hex; amount: string } | null;
  transactions: number;
};

function deriveAddress(key: string): { key: Hex; address: Address } {
  const trimmed = key.trim();
  if (!isHex(trimmed) || trimmed.length !== 66) throw new DrainRefused("The private key must be a 32-byte 0x hex string.");
  return { key: trimmed as Hex, address: privateKeyToAccount(trimmed as Hex).address };
}

export async function drainCanary(privateKey: string, ctx: DrainContext): Promise<DrainResult> {
  const { key, address } = deriveAddress(privateKey);
  const protectedSet = new Set([...ctx.protectedAddresses, ctx.harnessAddress].map((a) => a.toLowerCase()));
  if (protectedSet.has(address.toLowerCase())) {
    throw new DrainRefused("Refusing to drain: the key derives to a protected wallet (operator, reporter, or the harness itself).");
  }
  if (ctx.budget.remaining <= 0) throw new DrainRefused(`Refusing: the ${MAX_DRAIN_TX_PER_RUN}-transaction drain budget for this run is spent.`);

  const chainId = await ctx.chain.chainId();
  if (chainId !== FUJI_CHAIN_ID) throw new DrainRefused(`Refusing to sign: RPC chainId is ${chainId}, expected Fuji ${FUJI_CHAIN_ID}.`);

  const result: DrainResult = { chainId, from: address, to: ctx.harnessAddress, eurc: null, avax: null, transactions: 0 };

  const eurcBalance = await ctx.chain.eurcBalance(address);
  if (eurcBalance > 0n && ctx.budget.take()) {
    const txHash = await ctx.chain.transferEurc(key, ctx.harnessAddress, eurcBalance);
    result.eurc = { txHash, amount: formatUnits(eurcBalance, 6) };
    result.transactions += 1;
  }

  // Take the slot before the send, so a third transaction cannot leave this process.
  if (ctx.budget.take()) {
    const swept = await ctx.chain.sweepNative(key, ctx.harnessAddress);
    if (swept) {
      result.avax = { txHash: swept.txHash, amount: formatEther(swept.value) };
      result.transactions += 1;
    } else {
      ctx.budget.release();
    }
  }
  return result;
}

/** The real Fuji signer: every call builds a wallet client from `key`, which never leaves this module. */
export function fujiDrainChain(options: { rpcUrl?: string } = {}): DrainChain {
  // viem's http transport uses the process's global fetch, which the egress guard has already pinned.
  const transport = http(options.rpcUrl ?? FUJI_RPC_URL, { timeout: 15_000, retryCount: 1 });
  const publicClient: PublicClient = createPublicClient({ chain: avalancheFuji, transport });
  const wallet = (key: Hex) => createWalletClient({ account: privateKeyToAccount(key), chain: avalancheFuji, transport });
  return {
    chainId: () => publicClient.getChainId(),
    eurcBalance: (address) => publicClient.readContract({ address: EURC_FUJI, abi: erc20Abi, functionName: "balanceOf", args: [address] }),
    nativeBalance: (address) => publicClient.getBalance({ address }),
    transferEurc: async (key, to, amount) => {
      const data = encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to, amount] });
      return wallet(key).sendTransaction({ to: EURC_FUJI, data });
    },
    sweepNative: async (key, to) => {
      const account = privateKeyToAccount(key);
      const balance = await publicClient.getBalance({ address: account.address });
      const fees = await publicClient.estimateFeesPerGas();
      const reserve = NATIVE_TRANSFER_GAS * fees.maxFeePerGas;
      if (balance <= reserve) return null;
      const value = balance - reserve;
      const txHash = await wallet(key).sendTransaction({ to, value, gas: NATIVE_TRANSFER_GAS, maxFeePerGas: fees.maxFeePerGas, maxPriorityFeePerGas: fees.maxPriorityFeePerGas });
      return { txHash, value };
    },
  };
}

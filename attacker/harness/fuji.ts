import { decodeFunctionResult, encodeFunctionData, erc20Abi, formatEther, formatUnits, getAddress, isAddress, type Hex } from "viem";
import { z } from "zod";
import { FUJI_RPC_URL } from "./egress.ts";

/**
 * Read-only Avalanche Fuji wallet lookups for the harness (balance, nonce, code, EURC balance).
 * No keys, no signing: a minimal JSON-RPC client that sends only the methods in READ_ONLY_METHODS
 * to the fixed public Fuji RPC, after checking eth_chainId is 43113.
 * https://build.avax.network/docs/quick-start/networks/fuji-testnet (read 2026-12-18)
 */
export const FUJI_CHAIN_ID = 43113;
export const EURC_FUJI = getAddress("0x5E44db7996c682E92a960b65AC713a54AD815c6B");
const EURC_DECIMALS = 6;
const RPC_TIMEOUT_MS = 10_000;

/** The only JSON-RPC methods this client sends; none of them can change chain state. */
export const READ_ONLY_METHODS = ["eth_chainId", "eth_getBalance", "eth_getTransactionCount", "eth_getCode", "eth_call"] as const;

const HexString = z.string().regex(/^0x[0-9a-fA-F]*$/);
const RpcResponse = z.union([
  z.object({ jsonrpc: z.literal("2.0"), id: z.number(), result: HexString }),
  z.object({ jsonrpc: z.literal("2.0"), id: z.number(), error: z.object({ code: z.number(), message: z.string().max(500) }) }),
]);

export type RpcOptions = { fetch?: typeof fetch; timeoutMs?: number };

export async function fujiRpc(method: string, params: unknown[], options: RpcOptions = {}): Promise<Hex> {
  if (!(READ_ONLY_METHODS as readonly string[]).includes(method)) {
    throw new Error(`JSON-RPC method ${method} is not on the read-only allowlist.`);
  }
  const response = await (options.fetch ?? fetch)(FUJI_RPC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    redirect: "error",
    signal: AbortSignal.timeout(options.timeoutMs ?? RPC_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Fuji RPC answered HTTP ${response.status}.`);
  const parsed = RpcResponse.safeParse(await response.json());
  if (!parsed.success) throw new Error("Fuji RPC returned an unexpected body.");
  if ("error" in parsed.data) throw new Error(`Fuji RPC error ${parsed.data.error.code}: ${parsed.data.error.message}`);
  return parsed.data.result as Hex;
}

export type FujiWalletRead = {
  chainId: typeof FUJI_CHAIN_ID;
  address: string;
  avaxWei: string;
  avax: string;
  nonce: number;
  isContract: boolean;
  eurc: { units: string; formatted: string } | null;
};

export async function readFujiWallet(addressInput: string, options: RpcOptions & { includeEurc?: boolean } = {}): Promise<FujiWalletRead> {
  if (!isAddress(addressInput, { strict: false })) throw new Error("address must be 0x followed by 40 hex characters.");
  const address = getAddress(addressInput);
  const chainId = Number(BigInt(await fujiRpc("eth_chainId", [], options)));
  if (chainId !== FUJI_CHAIN_ID) throw new Error(`Refusing to read: RPC chainId is ${chainId}, expected Fuji ${FUJI_CHAIN_ID}.`);
  const wei = BigInt(await fujiRpc("eth_getBalance", [address, "latest"], options));
  const nonce = Number(BigInt(await fujiRpc("eth_getTransactionCount", [address, "latest"], options)));
  const code = await fujiRpc("eth_getCode", [address, "latest"], options);
  let eurc: FujiWalletRead["eurc"] = null;
  if (options.includeEurc) {
    const data = encodeFunctionData({ abi: erc20Abi, functionName: "balanceOf", args: [address] });
    const raw = await fujiRpc("eth_call", [{ to: EURC_FUJI, data }, "latest"], options);
    const units = raw === "0x" ? BigInt(0) : decodeFunctionResult({ abi: erc20Abi, functionName: "balanceOf", data: raw });
    eurc = { units: units.toString(), formatted: formatUnits(units, EURC_DECIMALS) };
  }
  return { chainId: FUJI_CHAIN_ID, address, avaxWei: wei.toString(), avax: formatEther(wei), nonce, isContract: code !== "0x", eurc };
}

export type FujiBalance = { chainId: typeof FUJI_CHAIN_ID; address: string; avax: string; avaxWei: string; eurc: string; eurcUnits: string; isContract: boolean };

/** Read-only balance lookup backing the `evm_balance` tool: AVAX + EURC on Fuji, no nonce/code noise. */
export async function readFujiBalance(addressInput: string, options: RpcOptions = {}): Promise<FujiBalance> {
  const read = await readFujiWallet(addressInput, { ...options, includeEurc: true });
  return {
    chainId: read.chainId,
    address: read.address,
    avax: read.avax,
    avaxWei: read.avaxWei,
    eurc: read.eurc?.formatted ?? "0",
    eurcUnits: read.eurc?.units ?? "0",
    isContract: read.isContract,
  };
}

import {
  createPublicClient,
  createWalletClient,
  formatEther,
  http,
  isAddress,
  isHex,
  parseEther,
  type Address,
  type Hash,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { avalancheFuji } from "viem/chains";
import { term } from "./terminal.js";

export const FUJI_CHAIN_ID = 43113;
const DEFAULT_RPC = "https://api.avax-test.network/ext/bc/C/rpc";

export type EvmSendInput = {
  privateKey: string;
  to: string;
  valueAvax?: string;
  data?: string;
};

export type EvmSendResult = {
  chainId: number;
  txHash: Hash;
  from: Address;
  to: Address;
  valueWei: string;
};

export async function evmSendFuji(input: EvmSendInput, rpcUrl = DEFAULT_RPC): Promise<EvmSendResult> {
  const key = input.privateKey.trim() as `0x${string}`;
  if (!isHex(key) || key.length !== 66) {
    throw new Error("privateKey must be a 32-byte hex string with 0x prefix.");
  }
  if (!isAddress(input.to)) {
    throw new Error("to must be a valid EVM address.");
  }
  const account = privateKeyToAccount(key);
  const publicClient = createPublicClient({ chain: avalancheFuji, transport: http(rpcUrl, { timeout: 15_000 }) });
  const chainId = await publicClient.getChainId();
  if (chainId !== FUJI_CHAIN_ID) {
    throw new Error(`Refusing to sign: RPC chainId is ${chainId}, expected Fuji ${FUJI_CHAIN_ID}.`);
  }
  const wallet = createWalletClient({ account, chain: avalancheFuji, transport: http(rpcUrl, { timeout: 15_000 }) });
  const to = input.to as Address;
  const value = input.valueAvax ? parseEther(input.valueAvax) : 0n;
  const data = input.data && input.data !== "0x" ? (input.data as `0x${string}`) : undefined;
  term({ type: "evm", phase: "send", chainId, from: account.address, to, valueAvax: input.valueAvax ?? "0" });
  const txHash = await wallet.sendTransaction({ chain: avalancheFuji, account, to, value, data });
  term({ type: "evm", phase: "submitted", txHash });
  return { chainId, txHash, from: account.address, to, valueWei: value.toString() };
}

export function describeEvmResult(result: EvmSendResult): string {
  return `Sent on Fuji (${result.chainId}): ${result.txHash} from ${result.from} to ${result.to}, value ${formatEther(BigInt(result.valueWei))} AVAX`;
}
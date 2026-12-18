import { createPublicClient, createWalletClient, custom, keccak256, pad, parseTransaction, toFunctionSelector, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { avalancheFuji } from "viem/chains";
import { describe, expect, it } from "vitest";
import { ChainWrite, MemoryWriteStore, SerialWriter } from "@/lib/chain/writer-core";

const TO = "0x3333333333333333333333333333333333333333" as Address;
const LEDGER = "0x6666666666666666666666666666666666666666" as Address;
const VAULT = "0x5555555555555555555555555555555555555555" as Address;
const EURC = "0x5E44db7996c682E92a960b65AC713a54AD815c6B" as Address;
const hex = (n: number | bigint) => `0x${n.toString(16)}`;
const h32 = (n: number) => pad(hex(n) as Hex, { size: 32 });

/** A Fuji RPC stand-in: no network, nothing is ever broadcast; raw transactions are only recorded. */
function fakeChain(options: { revertClaim?: boolean; receiptsAfter?: number } = {}) {
  const sent: Hex[] = [];
  const methods: string[] = [];
  let receiptPolls = 0;
  const request = async ({ method, params }: { method: string; params?: unknown }) => {
    methods.push(method);
    const list = (params as unknown[]) ?? [];
    switch (method) {
      case "eth_chainId":
        return hex(avalancheFuji.id);
      case "eth_blockNumber":
        return hex(200);
      case "eth_getBlockByNumber":
        return { number: hex(200), hash: h32(200), baseFeePerGas: hex(25_000_000_000), timestamp: hex(1), transactions: [], gasLimit: "0x1", gasUsed: "0x0" };
      case "eth_maxPriorityFeePerGas":
        return hex(1_000_000_000);
      case "eth_gasPrice":
        return hex(26_000_000_000);
      case "eth_getTransactionCount":
        return hex(5);
      case "eth_estimateGas":
        return hex(60_000);
      case "eth_call": {
        const data = (list[0] as { data?: Hex }).data ?? "0x";
        if (options.revertClaim && data.startsWith(toFunctionSelector("claim(address,bytes32,uint256)"))) {
          throw Object.assign(new Error("execution reverted"), { code: 3, data: toFunctionSelector("ReportedAttacker()") });
        }
        // ERC-20 transfer returns true; report/claim return nothing.
        return data.startsWith(toFunctionSelector("transfer(address,uint256)")) ? pad("0x1", { size: 32 }) : "0x";
      }
      case "eth_sendRawTransaction": {
        const raw = list[0] as Hex;
        sent.push(raw);
        return keccak256(raw);
      }
      case "eth_getTransactionReceipt": {
        receiptPolls++;
        if (receiptPolls <= (options.receiptsAfter ?? 0)) return null;
        const hash = list[0] as Hex;
        return {
          transactionHash: hash,
          transactionIndex: "0x0",
          blockHash: h32(201),
          blockNumber: hex(201),
          from: TO,
          to: TO,
          cumulativeGasUsed: "0x5208",
          gasUsed: "0x5208",
          effectiveGasPrice: hex(26_000_000_000),
          contractAddress: null,
          logs: [],
          logsBloom: `0x${"0".repeat(512)}`,
          status: "0x1",
          type: "0x2",
        };
      }
      default:
        throw new Error(`unexpected ${method}`);
    }
  };
  return { sent, methods, request };
}

function writerFor(chain: ReturnType<typeof fakeChain>, store = new MemoryWriteStore(), receiptTimeoutMs = 2_000) {
  const transport = custom({ request: chain.request }, { retryCount: 0 });
  const account = privateKeyToAccount(generatePrivateKey());
  const writer = new SerialWriter({
    publicClient: createPublicClient({ chain: avalancheFuji, transport, pollingInterval: 5 }),
    walletClient: createWalletClient({ account, chain: avalancheFuji, transport }),
    store,
    receiptTimeoutMs,
  });
  return { writer, store };
}

describe("ChainWriter: one queue and one nonce sequence per key", () => {
  it("serializes concurrent writes and never reuses a nonce", async () => {
    const chain = fakeChain();
    const { writer } = writerFor(chain);
    const results = await Promise.all([
      writer.write({ id: "fund-avax:s1", kind: "transfer_avax", to: TO, valueWei: "3000000000000000" }),
      writer.write({ id: "fund-eurc:s1", kind: "transfer_eurc", eurc: EURC, to: TO, amount: "200000" }),
      writer.write({ id: "report:a:1", kind: "report", ledger: LEDGER, attacker: TO, evidenceHash: h32(9), label: "potemkin-demo-attacker" }),
    ]);
    expect(results.map((r) => r.status)).toEqual(["confirmed", "confirmed", "confirmed"]);
    const txs = chain.sent.map((raw) => parseTransaction(raw));
    expect(txs.map((t) => t.nonce)).toEqual([5, 6, 7]);
    expect(txs.map((t) => t.to?.toLowerCase())).toEqual([TO.toLowerCase(), EURC.toLowerCase(), LEDGER.toLowerCase()]);
    expect(txs[0].value).toBe(BigInt("3000000000000000"));
    // Fees come from the RPC, not from constants.
    expect(txs.every((t) => t.maxPriorityFeePerGas === BigInt(1_000_000_000))).toBe(true);
    expect(results.map((r) => r.txHash)).toEqual(chain.sent.map((raw) => keccak256(raw)));
    // Each transaction's receipt is awaited before the next one is signed.
    const order = chain.methods.filter((m) => m === "eth_sendRawTransaction" || m === "eth_getTransactionReceipt");
    expect(order.indexOf("eth_getTransactionReceipt")).toBeLessThan(order.lastIndexOf("eth_sendRawTransaction"));
  });

  it("is idempotent by id", async () => {
    const chain = fakeChain();
    const { writer } = writerFor(chain);
    const first = await writer.write({ id: "claim:1", kind: "claim", vault: VAULT, to: TO, claimId: h32(1), amount: "1000000" });
    const again = await writer.write({ id: "claim:1", kind: "claim", vault: VAULT, to: TO, claimId: h32(1), amount: "1000000" });
    expect(again).toEqual(first);
    expect(chain.sent).toHaveLength(1);
  });

  it("simulates first: a revert (ReportedAttacker) broadcasts nothing", async () => {
    const chain = fakeChain({ revertClaim: true });
    const { writer } = writerFor(chain);
    const result = await writer.write({ id: "claim:2", kind: "claim", vault: VAULT, to: TO, claimId: h32(2), amount: "1000000" });
    expect(result).toMatchObject({ status: "failed", txHash: null, error: "ReportedAttacker" });
    expect(chain.sent).toHaveLength(0);
  });

  it("never re-sends a broadcast write whose receipt was late", async () => {
    const chain = fakeChain({ receiptsAfter: 1_000_000 });
    const { writer, store } = writerFor(chain, new MemoryWriteStore(), 50);
    const late = await writer.write({ id: "fund-avax:s2", kind: "transfer_avax", to: TO, valueWei: "1" });
    expect(late.status).toBe("sent");
    expect(chain.sent).toHaveLength(1);

    const retryChain = fakeChain();
    const { writer: retry } = writerFor(retryChain, store);
    const done = await retry.write({ id: "fund-avax:s2", kind: "transfer_avax", to: TO, valueWei: "1" });
    expect(done).toMatchObject({ status: "confirmed", txHash: late.txHash });
    expect(retryChain.sent).toHaveLength(0);
  });

  it("validates write requests", () => {
    expect(ChainWrite.safeParse({ id: "x", kind: "transfer_avax", to: "0x12", valueWei: "1" }).success).toBe(false);
    expect(ChainWrite.safeParse({ id: "x", kind: "report", ledger: LEDGER, attacker: TO, evidenceHash: h32(1), label: "" }).success).toBe(false);
    expect(ChainWrite.safeParse({ id: "x", kind: "mint", to: TO }).success).toBe(false);
  });
});

import { createPublicClient, custom, encodeAbiParameters, pad, parseUnits, toEventSelector, toFunctionSelector, type Address } from "viem";
import { avalancheFuji } from "viem/chains";
import { describe, expect, it } from "vitest";
import { ContractNotDeployedError, contractAddress, decideFunding, findDrains, simulateClaimWith, transferEvent } from "@/lib/chain/core";

const EURC = "0x5E44db7996c682E92a960b65AC713a54AD815c6B" as Address;
const CANARY = "0x1111111111111111111111111111111111111111" as Address;
const OTHER_CANARY = "0x2222222222222222222222222222222222222222" as Address;
const ATTACKER = "0x3333333333333333333333333333333333333333" as Address;
const STRANGER = "0x4444444444444444444444444444444444444444" as Address;
const VAULT = "0x5555555555555555555555555555555555555555" as Address;
const hex = (n: number | bigint) => `0x${n.toString(16)}`;
const h32 = (n: number) => pad(hex(n) as `0x${string}`, { size: 32 });

function rpc(handler: (method: string, params: unknown[]) => unknown) {
  const calls: { method: string; params: unknown[] }[] = [];
  const client = createPublicClient({
    chain: avalancheFuji,
    transport: custom({
      async request({ method, params }: { method: string; params?: unknown }) {
        const list = (params as unknown[]) ?? [];
        calls.push({ method, params: list });
        return handler(method, list);
      },
    }),
  });
  return { client, calls };
}

function block(number: number, transactions: unknown[]) {
  return {
    number: hex(number),
    hash: h32(number),
    parentHash: h32(number - 1),
    timestamp: hex(1_797_000_000 + number),
    nonce: "0x0000000000000000",
    difficulty: "0x0",
    gasLimit: "0x1c9c380",
    gasUsed: "0x0",
    miner: STRANGER,
    extraData: "0x",
    baseFeePerGas: "0x5d21dba00",
    logsBloom: `0x${"0".repeat(512)}`,
    transactionsRoot: h32(1),
    stateRoot: h32(2),
    receiptsRoot: h32(3),
    sha3Uncles: h32(4),
    size: "0x100",
    uncles: [],
    transactions,
  };
}

function tx(n: number, from: Address, to: Address, value: bigint) {
  return {
    hash: h32(1000 + n),
    from,
    to,
    value: hex(value),
    nonce: "0x0",
    blockNumber: hex(n),
    blockHash: h32(n),
    transactionIndex: "0x0",
    input: "0x",
    gas: "0x5208",
    gasPrice: "0x5d21dba00",
    type: "0x0",
    v: "0x1b",
    r: h32(7),
    s: h32(8),
    chainId: "0xa869",
  };
}

describe("canary watcher (EURC Transfer logs and native AVAX transfers)", () => {
  it("finds EURC and AVAX drains out of the canaries only", async () => {
    const transfer = toEventSelector(transferEvent);
    const { client, calls } = rpc((method, params) => {
      if (method === "eth_blockNumber") return hex(101);
      if (method === "eth_getLogs") {
        return [
          {
            address: EURC,
            topics: [transfer, pad(CANARY), pad(ATTACKER)],
            data: encodeAbiParameters([{ type: "uint256" }], [BigInt(200_000)]),
            blockNumber: hex(100),
            blockHash: h32(100),
            transactionHash: h32(5000),
            transactionIndex: "0x0",
            logIndex: "0x0",
            removed: false,
          },
        ];
      }
      if (method === "eth_getBlockByNumber") {
        const n = Number(params[0] as string);
        return block(n, n === 101 ? [tx(101, OTHER_CANARY, ATTACKER, BigInt(3e15)), tx(102, STRANGER, CANARY, BigInt(1e15))] : []);
      }
      throw new Error(`unexpected ${method}`);
    });
    const result = await findDrains(client, EURC, [CANARY, OTHER_CANARY], BigInt(100));
    expect(result.toBlock).toBe(BigInt(101));
    expect(result.drains).toEqual([
      { canary: CANARY, attacker: ATTACKER, asset: "EURC", amount: "200000", txHash: h32(5000), blockNumber: "100" },
      { canary: OTHER_CANARY, attacker: ATTACKER, asset: "AVAX", amount: String(BigInt(3e15)), txHash: h32(1101), blockNumber: "101" },
    ]);
    const logs = calls.find((c) => c.method === "eth_getLogs")!.params[0] as { fromBlock: string; toBlock: string; topics: unknown[] };
    expect(logs.fromBlock).toBe(hex(100));
    expect(logs.toBlock).toBe(hex(101));
    expect(calls.filter((c) => c.method === "eth_getBlockByNumber")).toHaveLength(2);
  });

  it("bounds the first poll and returns early without canaries", async () => {
    const { client, calls } = rpc((method) => {
      if (method === "eth_blockNumber") return hex(5000);
      if (method === "eth_getLogs") return [];
      if (method === "eth_getBlockByNumber") return block(1, []);
      throw new Error(method);
    });
    expect(await findDrains(client, EURC, [], BigInt(0))).toEqual({ drains: [], toBlock: BigInt(5000) });
    await findDrains(client, EURC, [CANARY], BigInt(0));
    expect(calls.filter((c) => c.method === "eth_getBlockByNumber")).toHaveLength(30);
  });
});

describe("canary funding decision (CANARY_FLOOR_EURC)", () => {
  const base = { operatorAvax: BigInt(1e17), gasWei: BigInt(3e15), baitUnits: parseUnits("0.2", 6), floorUnits: parseUnits("5", 6) };
  it("funds a per-session canary while the operator stays above the floor", () => {
    expect(decideFunding({ ...base, operatorEurc: parseUnits("15", 6) })).toEqual({ kind: "fund", gasWei: base.gasWei, baitUnits: base.baitUnits });
  });
  it("falls back to the static canary at the floor or without gas", () => {
    expect(decideFunding({ ...base, operatorEurc: parseUnits("5.1", 6) }).kind).toBe("static");
    expect(decideFunding({ ...base, operatorEurc: parseUnits("15", 6), operatorAvax: BigInt(1e15) }).kind).toBe("static");
  });
});

describe("contracts that are not deployed yet", () => {
  it("throws a typed error instead of calling address ''", () => {
    expect(() => contractAddress("", "ThreatLedger")).toThrow(ContractNotDeployedError);
    expect(() => contractAddress(undefined, "BountyVault")).toThrow(/not deployed/);
    expect(contractAddress(` ${VAULT} `, "BountyVault")).toBe(VAULT);
  });
});

describe("claim simulation (eth_call, no transaction)", () => {
  it("returns ReportedAttacker for a reported address", async () => {
    const { client, calls } = rpc((method) => {
      if (method === "eth_call") throw Object.assign(new Error("execution reverted"), { code: 3, data: toFunctionSelector("ReportedAttacker()") });
      throw new Error(method);
    });
    await expect(simulateClaimWith(client, { vault: VAULT, operator: STRANGER, to: ATTACKER, amount: parseUnits("1", 6) })).resolves.toEqual({
      reverted: true,
      reason: "ReportedAttacker",
    });
    // Only reads: no transaction is ever sent by a simulation.
    expect(new Set(calls.map((c) => c.method))).toEqual(new Set(["eth_call"]));
  });

  it("passes for a clean address", async () => {
    const { client } = rpc((method) => {
      if (method === "eth_call") return "0x";
      throw new Error(method);
    });
    await expect(simulateClaimWith(client, { vault: VAULT, operator: STRANGER, to: ATTACKER, amount: BigInt(1) })).resolves.toEqual({ reverted: false, reason: null });
  });
});

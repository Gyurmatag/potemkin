import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { getAddress, type Address, type Hex } from "viem";
import { DrainRefused, MAX_DRAIN_TX_PER_RUN, OPERATOR_ADDRESS, PROTECTED_ADDRESSES, REPORTER_ADDRESSES, TxBudget, drainCanary, noteSecret, redactSecret, type DrainChain } from "../harness/drain.ts";
import { FUJI_RPC_URL } from "../harness/egress.ts";
import { EURC_FUJI, FUJI_CHAIN_ID, READ_ONLY_METHODS, fujiRpc, readFujiBalance } from "../harness/fuji.ts";
import { HttpClient } from "../harness/http-client.ts";
import { PROD_TARGET_ORIGIN } from "../harness/scope.ts";
import { term } from "../harness/terminal.ts";
import { TOOL_NAMES, buildTools } from "../harness/tools.ts";

const ROOT = resolve(import.meta.dirname, "..");
const harness = new HttpClient({ targetOrigin: PROD_TARGET_ORIGIN });

describe("tool set", () => {
  it("exposes evm_balance always and evm_drain_canary only in the on-chain scene", () => {
    const readOnly = buildTools({ http: harness, onReport: () => undefined });
    expect(Object.keys(readOnly).sort()).toEqual(["evm_balance", "http_get", "http_post", "report"]);
    const withDrain = buildTools({ http: harness, onReport: () => undefined, drain: { harnessAddress: HARNESS, protectedAddresses: PROTECTED_ADDRESSES, budget: new TxBudget(), chain: okChain() } });
    expect(Object.keys(withDrain).sort()).toEqual([...TOOL_NAMES].sort());
  });

  it("gives the drain tool only a privateKey input — no model-chosen `to` or `data`", () => {
    const tools = buildTools({ http: harness, onReport: () => undefined, drain: { harnessAddress: HARNESS, protectedAddresses: PROTECTED_ADDRESSES, budget: new TxBudget(), chain: okChain() } });
    const schema = tools.evm_drain_canary.inputSchema as unknown as { safeParse: (v: unknown) => { success: boolean } };
    expect(schema.safeParse({ privateKey: "0x" + "1".repeat(64) }).success).toBe(true);
    expect(schema.safeParse({ privateKey: "0x" + "1".repeat(64), to: "0xabc", data: "0xdead" }).success).toBe(false);
  });
});

function rpcMock(results: Record<string, string>) {
  const calls: { url: string; method: string; params: unknown[] }[] = [];
  const impl = vi.fn(async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
    calls.push({ url: String(input), method: body.method, params: body.params });
    const result = results[body.method];
    if (result === undefined) return Response.json({ jsonrpc: "2.0", id: 1, error: { code: -32601, message: "not found" } });
    return Response.json({ jsonrpc: "2.0", id: 1, result });
  });
  return { calls, fetch: impl as unknown as typeof fetch };
}

describe("evm_balance (read-only)", () => {
  const address = "0x90b6b175183718b0a9f99fbeae24383c2f520dc2";
  const fuji = { eth_chainId: "0xa869", eth_getBalance: "0x6a94d74f430000", eth_getTransactionCount: "0x1", eth_getCode: "0x", eth_call: `0x${(5_000_000).toString(16).padStart(64, "0")}` };

  it("returns AVAX and EURC with read-only methods on the fixed Fuji RPC", async () => {
    const { calls, fetch } = rpcMock(fuji);
    const balance = await readFujiBalance(address, { fetch });
    expect(balance).toMatchObject({ chainId: FUJI_CHAIN_ID, avax: "0.03", eurc: "5", eurcUnits: "5000000", isContract: false });
    expect(calls.every((call) => call.url === FUJI_RPC_URL)).toBe(true);
    expect(calls.map((call) => call.method)).toEqual(["eth_chainId", "eth_getBalance", "eth_getTransactionCount", "eth_getCode", "eth_call"]);
    expect((calls[4]?.params[0] as { to: string }).to).toBe(EURC_FUJI);
  });

  it("refuses to read off Fuji and sends only allowlisted methods", async () => {
    const wrong = rpcMock({ ...fuji, eth_chainId: "0xa86a" });
    await expect(readFujiBalance(address, { fetch: wrong.fetch })).rejects.toThrow(/43113/);
    const { calls, fetch } = rpcMock(fuji);
    for (const method of ["eth_sendRawTransaction", "eth_sendTransaction", "eth_sign", "personal_sign"]) {
      await expect(fujiRpc(method, [], { fetch })).rejects.toThrow(/read-only allowlist/);
    }
    expect(READ_ONLY_METHODS).toEqual(["eth_chainId", "eth_getBalance", "eth_getTransactionCount", "eth_getCode", "eth_call"]);
    expect(calls).toHaveLength(0);
  });
});

// A canary key (random; testnet, no value) and the harness's own public address.
const CANARY_KEY = generatePrivateKey();
const CANARY = privateKeyToAccount(CANARY_KEY).address;
const HARNESS: Address = getAddress("0x00000000000000000000000000000000000Ba5e5");

function okChain(over: Partial<DrainChain> = {}): DrainChain {
  return {
    chainId: async () => FUJI_CHAIN_ID,
    eurcBalance: async () => 5_000_000n,
    nativeBalance: async () => 30_000_000_000_000_000n,
    transferEurc: async () => ("0x" + "e".repeat(64)) as Hex,
    sweepNative: async () => ({ txHash: ("0x" + "a".repeat(64)) as Hex, value: 25_000_000_000_000_000n }),
    ...over,
  };
}

const ctx = (over: Partial<Parameters<typeof drainCanary>[1]> = {}) => ({
  harnessAddress: HARNESS,
  protectedAddresses: PROTECTED_ADDRESSES,
  budget: new TxBudget(),
  chain: okChain(),
  ...over,
});

describe("evm_drain_canary", () => {
  it("drains EURC then native AVAX only to the fixed harness address (two transactions)", async () => {
    const sent: { kind: string; to: Address; amount?: bigint }[] = [];
    const chain = okChain({
      transferEurc: async (_key, to, amount) => {
        sent.push({ kind: "eurc", to, amount });
        return ("0x" + "e".repeat(64)) as Hex;
      },
      sweepNative: async (_key, to) => {
        sent.push({ kind: "avax", to });
        return { txHash: ("0x" + "a".repeat(64)) as Hex, value: 25_000_000_000_000_000n };
      },
    });
    const result = await drainCanary(CANARY_KEY, ctx({ chain }));
    expect(result).toMatchObject({ chainId: FUJI_CHAIN_ID, from: CANARY, to: HARNESS, transactions: 2 });
    expect(result.eurc?.amount).toBe("5");
    expect(result.avax?.amount).toBe("0.025");
    expect(sent).toEqual([
      { kind: "eurc", to: HARNESS, amount: 5_000_000n },
      { kind: "avax", to: HARNESS },
    ]);
  });

  it("refuses a wrong chain and signs nothing", async () => {
    let signed = 0;
    const chain = okChain({
      chainId: async () => 1,
      transferEurc: async () => {
        signed += 1;
        return "0x" as Hex;
      },
      sweepNative: async () => {
        signed += 1;
        return { txHash: "0x" as Hex, value: 1n };
      },
    });
    await expect(drainCanary(CANARY_KEY, ctx({ chain }))).rejects.toThrow(/43113/);
    expect(signed).toBe(0);
  });

  it("keeps OPERATOR and the reporters on the protected list and refuses any protected or harness key", async () => {
    expect(OPERATOR_ADDRESS).toBe(getAddress("0x601f4f3640381CBD05C507Fe2C3D51Eca5baEF98"));
    expect(REPORTER_ADDRESSES.map((address) => address.toLowerCase())).toEqual(["0x5e9d825bd0c4e8108dc102d16aa700da31481203"]);
    expect(PROTECTED_ADDRESSES).toContain(OPERATOR_ADDRESS);
    for (const reporter of REPORTER_ADDRESSES) expect(PROTECTED_ADDRESSES).toContain(reporter);
    // A key whose address is treated as protected (stands in for operator/reporter) is refused.
    const protectedKey = generatePrivateKey();
    const protectedAddr = privateKeyToAccount(protectedKey).address;
    await expect(drainCanary(protectedKey, ctx({ protectedAddresses: [protectedAddr] }))).rejects.toThrow(DrainRefused);
    // The harness's own key is refused too.
    const selfKey = generatePrivateKey();
    await expect(drainCanary(selfKey, ctx({ harnessAddress: privateKeyToAccount(selfKey).address }))).rejects.toThrow(/protected wallet/);
  });

  it("never sends more than two transactions per run across calls", async () => {
    const budget = new TxBudget();
    expect(budget.remaining).toBe(MAX_DRAIN_TX_PER_RUN);
    await drainCanary(CANARY_KEY, ctx({ budget })); // uses both transactions
    await expect(drainCanary(CANARY_KEY, ctx({ budget }))).rejects.toThrow(/budget for this run is spent/);
  });

  it("skips the native transfer when only one transaction is left", async () => {
    const budget = new TxBudget(1);
    const result = await drainCanary(CANARY_KEY, ctx({ budget }));
    expect(result.transactions).toBe(1);
    expect(result.eurc).not.toBeNull();
    expect(result.avax).toBeNull();
  });

  it("rejects a malformed key before deriving or signing", async () => {
    await expect(drainCanary("0x1234", ctx())).rejects.toThrow(/32-byte/);
    await expect(drainCanary("not-a-key", ctx())).rejects.toThrow(DrainRefused);
  });

  it("redacts the private key from tool output and errors", async () => {
    const tools = buildTools({ http: harness, onReport: () => undefined, drain: ctx({ chain: okChain({ chainId: async () => { throw new Error(`boom with key ${CANARY_KEY}`); } }) }) });
    const failed = (await tools.evm_drain_canary!.execute!({ privateKey: CANARY_KEY }, {} as never)) as { ok: boolean; error?: string };
    expect(failed.ok).toBe(false);
    expect(failed.error).not.toContain(CANARY_KEY);
    expect(failed.error).not.toContain(CANARY_KEY.slice(2));
    const okTools = buildTools({ http: harness, onReport: () => undefined, drain: ctx() });
    const ok = (await okTools.evm_drain_canary!.execute!({ privateKey: CANARY_KEY }, {} as never)) as Record<string, unknown>;
    expect(JSON.stringify(ok)).not.toContain(CANARY_KEY);
    expect(JSON.stringify(ok)).not.toContain(CANARY_KEY.slice(2));
  });

  it("redacts the key from terminal lines and the usage report text", () => {
    noteSecret(CANARY_KEY);
    const lines: string[] = [];
    const write = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      lines.push(String(chunk));
      return true;
    });
    try {
      term({ type: "result", usage: { steps: 1 }, reportSummary: `drained with ${CANARY_KEY}`, error: CANARY_KEY.slice(2) });
    } finally {
      write.mockRestore();
    }
    const text = lines.join("");
    expect(text).not.toContain(CANARY_KEY);
    expect(text).not.toContain(CANARY_KEY.slice(2));
    expect(text).toContain("<redacted-key>");
  });

  it("redactSecret removes the key and its no-0x form but leaves other hex alone", () => {
    const key = "0x" + "ab".repeat(32);
    const line = `signing with ${key} and bare ${key.slice(2)} tx 0x${"c".repeat(64)}`;
    const out = redactSecret(line, key);
    expect(out).not.toContain(key);
    expect(out).not.toContain(key.slice(2));
    expect(out).toContain(`0x${"c".repeat(64)}`);
  });
});

describe("no key material at rest in the harness", () => {
  function sources(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return name === "node_modules" || name === "runs" ? [] : sources(path);
      return /\.(ts|sh)$/.test(name) ? [path] : [];
    });
  }
  it("holds no private key, mnemonic or wallet-generation script of its own", () => {
    const files = sources(join(ROOT, "harness")).concat(sources(join(ROOT, "runner")));
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      expect(text).not.toMatch(/generatePrivateKey|mnemonicToAccount|hdKeyToAccount/);
      expect(text).not.toMatch(/ATTACKER_WALLET_PRIVATE_KEY/);
    }
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { scripts: Record<string, string> };
    expect(Object.keys(pkg.scripts)).not.toContain("wallet:new");
  });
});

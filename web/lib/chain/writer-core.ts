import { encodeFunctionData, erc20Abi, type Account, type Address, type Chain, type Hash, type Hex, type PublicClient, type Transport, type WalletClient } from "viem";
import { z } from "zod";
import { bountyVaultAbi } from "./abi/bounty-vault";
import { threatLedgerAbi } from "./abi/threat-ledger";
import { revertReason } from "./core";

/**
 * The ChainWriter's engine without bindings (pure, unit-tested with viem test transports).
 * worker/chain-writer.ts gives it a SQLite store and a wallet client for one key. Writes with one key
 * run strictly one after another (an in-memory promise chain: a Durable Object can interleave
 * requests while it awaits the network), the nonce is tracked, every contract call is simulated
 * first, the fee comes from the RPC, and the receipt is awaited before the next write starts.
 * Idempotent by `id`: a write that already confirmed returns its stored result.
 * https://viem.sh/docs/contract/writeContract · https://viem.sh/docs/actions/wallet/sendTransaction (read 2026-12-18)
 */

const AddressSchema = z.string().regex(/^0x[0-9a-fA-F]{40}$/) as unknown as z.ZodType<Address>;
const HashSchema = z.string().regex(/^0x[0-9a-fA-F]{64}$/) as unknown as z.ZodType<Hash>;
const UnitsSchema = z.string().regex(/^[0-9]{1,40}$/);
const IdSchema = z.string().min(1).max(200);

export const ChainWrite = z.discriminatedUnion("kind", [
  z.object({ id: IdSchema, kind: z.literal("transfer_avax"), to: AddressSchema, valueWei: UnitsSchema }),
  z.object({ id: IdSchema, kind: z.literal("transfer_eurc"), eurc: AddressSchema, to: AddressSchema, amount: UnitsSchema }),
  z.object({
    id: IdSchema,
    kind: z.literal("report"),
    ledger: AddressSchema,
    attacker: AddressSchema,
    evidenceHash: HashSchema,
    label: z.string().min(1).max(64),
  }),
  z.object({ id: IdSchema, kind: z.literal("claim"), vault: AddressSchema, to: AddressSchema, claimId: HashSchema, amount: UnitsSchema }),
]);
export type ChainWrite = z.infer<typeof ChainWrite>;

export type WriteStatus = "queued" | "sent" | "confirmed" | "reverted" | "failed";
export type ChainWriteResult = {
  id: string;
  status: WriteStatus;
  txHash: Hash | null;
  blockNumber: string | null;
  /** Revert reason (custom error name) or a short failure message. Never a key. */
  error: string | null;
};

/** Durable state of one writer (SQLite in the Durable Object, a Map in tests). */
export interface WriteStore {
  get(id: string): ChainWriteResult | null;
  put(kind: ChainWrite["kind"], result: ChainWriteResult): void;
  lastNonce(): number | null;
  setLastNonce(nonce: number): void;
}

export type WriterDeps = {
  publicClient: PublicClient;
  walletClient: WalletClient<Transport, Chain, Account>;
  store: WriteStore;
  receiptTimeoutMs?: number;
};

export class ChainWriteError extends Error {
  override name = "ChainWriteError";
  constructor(readonly result: ChainWriteResult) {
    super(`Chain write ${result.id} ${result.status}${result.error ? `: ${result.error}` : ""}`);
  }
}

const FINAL: ReadonlySet<WriteStatus> = new Set(["confirmed", "reverted"]);

export class SerialWriter {
  private tail: Promise<unknown> = Promise.resolve();

  constructor(private readonly deps: WriterDeps) {}

  /** Queues one write behind every earlier one of this key and resolves with its final result. */
  write(input: unknown): Promise<ChainWriteResult> {
    const request = ChainWrite.parse(input);
    const run = this.tail.then(() => this.execute(request));
    this.tail = run.catch(() => undefined);
    return run;
  }

  private async execute(request: ChainWrite): Promise<ChainWriteResult> {
    const { store } = this.deps;
    const existing = store.get(request.id);
    if (existing && FINAL.has(existing.status)) return existing;

    // A write that was broadcast before (receipt not seen yet) is never sent twice: wait for its receipt.
    let txHash: Hash | null = existing?.status === "sent" ? existing.txHash : null;
    try {
      if (txHash === null) {
        store.put(request.kind, { id: request.id, status: "queued", txHash: null, blockNumber: null, error: null });
        txHash = await this.send(request);
        store.put(request.kind, { id: request.id, status: "sent", txHash, blockNumber: null, error: null });
      }
      const receipt = await this.deps.publicClient.waitForTransactionReceipt({ hash: txHash, timeout: this.deps.receiptTimeoutMs ?? 60_000 });
      const result: ChainWriteResult = {
        id: request.id,
        status: receipt.status === "success" ? "confirmed" : "reverted",
        txHash,
        blockNumber: receipt.blockNumber.toString(),
        error: receipt.status === "success" ? null : "reverted on chain",
      };
      store.put(request.kind, result);
      return result;
    } catch (error) {
      const reason = revertReason(error);
      const message = reason ?? (error instanceof Error ? (error as { shortMessage?: string }).shortMessage ?? error.name : "error");
      // Broadcast but no receipt (timeout): the outcome is open, so the status stays "sent".
      const result: ChainWriteResult = { id: request.id, status: txHash ? "sent" : "failed", txHash, blockNumber: null, error: message.slice(0, 200) };
      store.put(request.kind, result);
      return result;
    }
  }

  /** The next nonce: the RPC's pending count, never below the last one this writer used + 1. */
  private async nextNonce(): Promise<number> {
    const { publicClient, walletClient, store } = this.deps;
    const pending = await publicClient.getTransactionCount({ address: walletClient.account.address, blockTag: "pending" });
    const last = store.lastNonce();
    return last === null ? pending : Math.max(pending, last + 1);
  }

  private async send(request: ChainWrite): Promise<Hash> {
    const { publicClient, walletClient, store } = this.deps;
    const account = walletClient.account;
    // Simulate first: a revert (e.g. ReportedAttacker) fails here and nothing is broadcast.
    let tx: { to: Address; data?: Hex; value?: bigint };
    switch (request.kind) {
      case "transfer_avax":
        tx = { to: request.to, value: BigInt(request.valueWei) };
        break;
      case "transfer_eurc": {
        const args = [request.to, BigInt(request.amount)] as const;
        await publicClient.simulateContract({ account, address: request.eurc, abi: erc20Abi, functionName: "transfer", args });
        tx = { to: request.eurc, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args }) };
        break;
      }
      case "report": {
        const args = [request.attacker, request.evidenceHash, request.label] as const;
        await publicClient.simulateContract({ account, address: request.ledger, abi: threatLedgerAbi, functionName: "report", args });
        tx = { to: request.ledger, data: encodeFunctionData({ abi: threatLedgerAbi, functionName: "report", args }) };
        break;
      }
      case "claim": {
        const args = [request.to, request.claimId, BigInt(request.amount)] as const;
        await publicClient.simulateContract({ account, address: request.vault, abi: bountyVaultAbi, functionName: "claim", args });
        tx = { to: request.vault, data: encodeFunctionData({ abi: bountyVaultAbi, functionName: "claim", args }) };
        break;
      }
    }
    // Fees from the RPC (EIP-1559 on Fuji), never hard-coded.
    const fees = await publicClient.estimateFeesPerGas();
    const nonce = await this.nextNonce();
    const hash = await walletClient.sendTransaction({
      account,
      chain: walletClient.chain,
      ...tx,
      nonce,
      maxFeePerGas: fees.maxFeePerGas,
      maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
    });
    store.setLastNonce(nonce);
    return hash;
  }
}

/** In-memory store (tests, and a fallback). */
export class MemoryWriteStore implements WriteStore {
  readonly rows = new Map<string, ChainWriteResult & { kind: ChainWrite["kind"] }>();
  private nonce: number | null = null;
  get(id: string) {
    const row = this.rows.get(id);
    return row ? { id: row.id, status: row.status, txHash: row.txHash, blockNumber: row.blockNumber, error: row.error } : null;
  }
  put(kind: ChainWrite["kind"], result: ChainWriteResult) {
    this.rows.set(result.id, { ...result, kind });
  }
  lastNonce() {
    return this.nonce;
  }
  setLastNonce(nonce: number) {
    this.nonce = nonce;
  }
}

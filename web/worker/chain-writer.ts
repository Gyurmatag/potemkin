import { DurableObject } from "cloudflare:workers";
import { createPublicClient, createWalletClient, http, type Hash } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { avalancheFuji } from "viem/chains";
import { SerialWriter, type ChainWrite, type ChainWriteResult, type WriteStatus, type WriteStore } from "../lib/chain/writer-core";
import { ChainSigner } from "../lib/types";

/**
 * One per signing key (`exports.ChainWriter.getByName("operator" | "reporter-2")`).
 * Every chain write goes through it, so writes with one key are serialized and nonces never collide
 * (cursor/06-village.md section 4). A Durable Object can interleave requests while it awaits the
 * network, so `SerialWriter` (lib/chain/writer-core.ts) chains them in memory; the `writes` table
 * keeps the queue state and the receipts across restarts, and `meta.last_nonce` the last nonce used.
 * Each write: simulate (contract calls), fees from the RPC, send, wait for the receipt.
 */

const KEY_SECRET: Record<ChainSigner, string> = {
  operator: "OPERATOR_PRIVATE_KEY",
  "reporter-2": "REPORTER_2_PRIVATE_KEY",
};

/** RPC timeout per call; receipts are awaited up to RECEIPT_TIMEOUT_MS (Fuji: about 2 s per block). */
const RPC_TIMEOUT_MS = 10_000;
const RECEIPT_TIMEOUT_MS = 60_000;

export class ChainWriter extends DurableObject<Env> {
  private writer: SerialWriter | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS writes (
          id TEXT PRIMARY KEY,
          kind TEXT NOT NULL,
          status TEXT NOT NULL,
          tx_hash TEXT,
          error TEXT,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      `);
      // Added after task 01's skeleton: the block of a confirmed write.
      const columns = this.ctx.storage.sql.exec<{ name: string }>("PRAGMA table_info(writes)").toArray().map((c) => c.name);
      if (!columns.includes("block_number")) this.ctx.storage.sql.exec("ALTER TABLE writes ADD COLUMN block_number TEXT");
    });
  }

  /** The signer this instance serves, from its name. */
  protected signer(): ChainSigner {
    const parsed = ChainSigner.safeParse(this.ctx.id.name);
    if (!parsed.success) throw new Error("ChainWriter must be addressed by signer name (getByName).");
    return parsed.data;
  }

  /** The signer's account. The private key is read from the Worker secret and never leaves this object. */
  protected account() {
    const signer = this.signer();
    const key = (this.env as unknown as Record<string, unknown>)[KEY_SECRET[signer]];
    if (typeof key !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(key.trim())) {
      throw new Error(`${KEY_SECRET[signer]} is not set.`);
    }
    return privateKeyToAccount(key.trim() as `0x${string}`);
  }

  /** Health check for /status: which address this writer signs with and how many writes are open. */
  async ping(): Promise<{ ok: true; signer: ChainSigner; address: `0x${string}`; pending: number }> {
    const pending = this.ctx.storage.sql
      .exec<{ count: number }>("SELECT COUNT(*) AS count FROM writes WHERE status IN ('queued', 'sent')")
      .one().count;
    return { ok: true, signer: this.signer(), address: this.account().address, pending };
  }

  /** Queues one write (lib/chain builds them) and resolves with its final result after the receipt. */
  async write(request: ChainWrite): Promise<ChainWriteResult> {
    return this.serial().write(request);
  }

  /** A stored write by id (idempotency key), for the console and retries. */
  async result(id: string): Promise<ChainWriteResult | null> {
    return this.store().get(id);
  }

  private serial(): SerialWriter {
    if (this.writer) return this.writer;
    const transport = http(this.env.FUJI_RPC_URL, { timeout: RPC_TIMEOUT_MS, retryCount: 1 });
    this.writer = new SerialWriter({
      publicClient: createPublicClient({ chain: avalancheFuji, transport }),
      walletClient: createWalletClient({ account: this.account(), chain: avalancheFuji, transport }),
      store: this.store(),
      receiptTimeoutMs: RECEIPT_TIMEOUT_MS,
    });
    return this.writer;
  }

  private store(): WriteStore {
    const sql = this.ctx.storage.sql;
    type Row = { id: string; status: string; tx_hash: string | null; error: string | null; block_number: string | null };
    return {
      get: (id) => {
        const row = sql.exec<Row>("SELECT id, status, tx_hash, error, block_number FROM writes WHERE id = ?", id).toArray()[0];
        return row
          ? { id: row.id, status: row.status as WriteStatus, txHash: (row.tx_hash as Hash | null) ?? null, blockNumber: row.block_number, error: row.error }
          : null;
      },
      put: (kind, result) => {
        const now = Date.now();
        sql.exec(
          `INSERT INTO writes (id, kind, status, tx_hash, error, block_number, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET status = excluded.status, tx_hash = excluded.tx_hash, error = excluded.error,
             block_number = excluded.block_number, updated_at = excluded.updated_at`,
          result.id,
          kind,
          result.status,
          result.txHash,
          result.error,
          result.blockNumber,
          now,
          now,
        );
      },
      lastNonce: () => {
        const row = sql.exec<{ value: string }>("SELECT value FROM meta WHERE key = 'last_nonce'").toArray()[0];
        return row ? Number(row.value) : null;
      },
      setLastNonce: (nonce) => {
        sql.exec("INSERT INTO meta (key, value) VALUES ('last_nonce', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", String(nonce));
      },
    };
  }
}

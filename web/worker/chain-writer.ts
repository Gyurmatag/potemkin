import { DurableObject } from "cloudflare:workers";
import { privateKeyToAccount } from "viem/accounts";
import { ChainSigner } from "../lib/types";

/**
 * One per signing key (`exports.ChainWriter.getByName("operator" | "reporter-2")`).
 * Every chain write goes through it, so writes with one key are serialized and nonces never collide
 * (cursor/06-village.md section 4). A Durable Object runs one request at a time per instance, and
 * the `writes` table keeps the queue and the receipts across restarts.
 * Task 01 ships this working skeleton (key -> address, queue table, RPC health); task 06 adds the
 * viem wallet client, `simulateContract` before every write, and receipt waiting (canary funding, refill, ThreatLedger.report, BountyVault claims).
 */

const KEY_SECRET: Record<ChainSigner, string> = {
  operator: "OPERATOR_PRIVATE_KEY",
  "reporter-2": "REPORTER_2_PRIVATE_KEY",
};

export class ChainWriter extends DurableObject<Env> {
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
      `);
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
}

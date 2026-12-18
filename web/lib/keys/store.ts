import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { env } from "cloudflare:workers";
import { sessions, sites } from "@/db/schema";
import { accountKeys } from "@/db/keys-schema";
import { openKey, sealKey } from "./crypto";

/** Bring-your-own keys (DECISIONS S26): one encrypted key per owner and provider. */
export type KeyProvider = "xai";
export type KeyMeta = { provider: KeyProvider; last4: string; createdAt: number; verifiedAt: number };

const db = () => drizzle(env.DB);

export async function saveKey(owner: string, provider: KeyProvider, plain: string): Promise<KeyMeta> {
  const { ciphertext, iv } = await sealKey(plain, owner, provider);
  const now = Date.now();
  const meta: KeyMeta = { provider, last4: plain.slice(-4), createdAt: now, verifiedAt: now };
  await db()
    .insert(accountKeys)
    .values({ ownerId: owner, provider, ciphertext, iv, last4: meta.last4, createdAt: now, verifiedAt: now })
    .onConflictDoUpdate({
      target: [accountKeys.ownerId, accountKeys.provider],
      set: { ciphertext, iv, last4: meta.last4, createdAt: now, verifiedAt: now },
    });
  return meta;
}

export async function keyMeta(owner: string, provider: KeyProvider = "xai"): Promise<KeyMeta | null> {
  const [row] = await db()
    .select({ last4: accountKeys.last4, createdAt: accountKeys.createdAt, verifiedAt: accountKeys.verifiedAt })
    .from(accountKeys)
    .where(and(eq(accountKeys.ownerId, owner), eq(accountKeys.provider, provider)))
    .limit(1);
  return row ? { provider, ...row } : null;
}

export async function deleteKey(owner: string, provider: KeyProvider = "xai"): Promise<void> {
  await db()
    .delete(accountKeys)
    .where(and(eq(accountKeys.ownerId, owner), eq(accountKeys.provider, provider)));
}

/** The owner's key in the clear, for one model call. Null when the owner has none. */
export async function ownerKey(owner: string, provider: KeyProvider = "xai"): Promise<string | null> {
  const [row] = await db()
    .select({ ciphertext: accountKeys.ciphertext, iv: accountKeys.iv })
    .from(accountKeys)
    .where(and(eq(accountKeys.ownerId, owner), eq(accountKeys.provider, provider)))
    .limit(1);
  return row ? openKey(row.ciphertext, row.iv, owner, provider) : null;
}

/**
 * The key that pays for one attacker session's decoys: the session's site → the site's owner → the owner's
 * key. Null (the hosted key) for CTF/edge sessions, sites without an owner and owners without a key.
 */
export async function keyForSession(sessionId: string, provider: KeyProvider = "xai"): Promise<string | null> {
  const [row] = await db()
    .select({ owner: sites.ownerUserId })
    .from(sessions)
    .innerJoin(sites, eq(sites.id, sessions.site))
    .where(eq(sessions.id, sessionId))
    .limit(1);
  return row?.owner ? ownerKey(row.owner, provider) : null;
}

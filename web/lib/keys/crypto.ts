import { requiredSecret } from "@/lib/env";
import { open, seal } from "./envelope";

/** The BYOK envelope (lib/keys/envelope.ts) keyed from SESSION_SECRET, so no new secret is needed. */
export function sealKey(plain: string, owner: string, provider: string): Promise<{ ciphertext: string; iv: string }> {
  return seal(requiredSecret("SESSION_SECRET"), plain, owner, provider);
}

export function openKey(ciphertext: string, iv: string, owner: string, provider: string): Promise<string> {
  return open(requiredSecret("SESSION_SECRET"), ciphertext, iv, owner, provider);
}

/**
 * Envelope for bring-your-own keys (DECISIONS S26), pure so it can be tested without the Workers env:
 * AES-256-GCM with a key-encryption key derived from a base secret by HKDF-SHA-256 and a fixed label.
 * The additional data binds each ciphertext to its owner and provider: a row copied to another owner
 * does not decrypt. https://developers.cloudflare.com/workers/runtime-apis/web-crypto/ (read 2026-12-18)
 */
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const keks = new Map<string, Promise<CryptoKey>>();

function keyEncryptionKey(base: string): Promise<CryptoKey> {
  if (base.length < 32) return Promise.reject(new Error("The base secret is too short."));
  let kek = keks.get(base);
  if (!kek) {
    kek = crypto.subtle
      .importKey("raw", encoder.encode(base), "HKDF", false, ["deriveKey"])
      .then((material) =>
        crypto.subtle.deriveKey(
          { name: "HKDF", hash: "SHA-256", salt: encoder.encode("potemkin/byok"), info: encoder.encode("potemkin/byok/aes-256-gcm/v1") },
          material,
          { name: "AES-GCM", length: 256 },
          false,
          ["encrypt", "decrypt"],
        ),
      );
    keks.set(base, kek);
  }
  return kek;
}

const toBase64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
const fromBase64 = (value: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
const bound = (owner: string, provider: string) => encoder.encode(`${owner}\n${provider}`);

export async function seal(base: string, plain: string, owner: string, provider: string): Promise<{ ciphertext: string; iv: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: bound(owner, provider) }, await keyEncryptionKey(base), encoder.encode(plain));
  return { ciphertext: toBase64(new Uint8Array(sealed)), iv: toBase64(iv) };
}

export async function open(base: string, ciphertext: string, iv: string, owner: string, provider: string): Promise<string> {
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(iv), additionalData: bound(owner, provider) },
    await keyEncryptionKey(base),
    fromBase64(ciphertext),
  );
  return decoder.decode(plain);
}

import { env, waitUntil } from "cloudflare:workers";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { emailOTP } from "better-auth/plugins";
import { drizzle } from "drizzle-orm/d1";
import { authSchema } from "@/db/auth-schema";
import { secret } from "@/lib/env";
import { OTP_MINUTES } from "@/lib/email/constants";
import { sendLoginCode } from "@/lib/email/send-login-code";

/**
 * Accounts: Better Auth with email one-time codes (sign-in also signs up an unknown email), stored in
 * D1 through the drizzle adapter, the code sent by Cloudflare Email Sending as a React Email.
 * https://www.better-auth.com/docs/plugins/email-otp, /docs/adapters/drizzle (read 2026-12-18)
 *
 * No new secret: the Better Auth secret is derived from SESSION_SECRET with HMAC-SHA-256 and a fixed
 * label, so it is independent of the passcode cookie's key but needs nothing new in .dev.vars.
 */
export { OTP_MINUTES };

async function deriveSecret(base: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(base), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("potemkin/better-auth/v1"));
  return btoa(String.fromCharCode(...new Uint8Array(mac)));
}

function text(name: "PUBLIC_ORIGIN"): string | undefined {
  const value = (env as unknown as Record<string, unknown>)[name];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function createAuth(authSecret: string) {
  return betterAuth({
    appName: "Potemkin",
    secret: authSecret,
    // The console answers on more than one host (cloudflare.config.ts DOMAINS) and on localhost in dev,
    // so the base URL is the request's host, but only from this list (Better Auth's dynamic baseURL).
    baseURL: {
      allowedHosts: ["potemkin.shiwa.io", "vienna.shiwa.io", "127.0.0.1:5190", "localhost:5190", "localhost:5173"],
      fallback: text("PUBLIC_ORIGIN") ?? "https://potemkin.shiwa.io",
    },
    trustedOrigins: [text("PUBLIC_ORIGIN") ?? "https://potemkin.shiwa.io", "https://vienna.shiwa.io", "http://127.0.0.1:5190", "http://localhost:5190", "http://localhost:5173"],
    database: drizzleAdapter(drizzle(env.DB), { provider: "sqlite", schema: authSchema }),
    advanced: { cookiePrefix: "potemkin" },
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: OTP_MINUTES * 60,
        allowedAttempts: 5,
        // Not awaited, so the response time does not tell whether an account exists (the docs' advice).
        async sendVerificationOTP({ email, otp }) {
          waitUntil(
            sendLoginCode(email, otp, OTP_MINUTES).catch((error: unknown) => {
              console.error("login code email failed", error instanceof Error ? error.message : String(error));
            }),
          );
        },
      }),
    ],
  });
}

type Auth = ReturnType<typeof createAuth>;
let instance: Promise<Auth> | null = null;

/** The Better Auth instance, built once per isolate. */
export function getAuth(): Promise<Auth> {
  instance ??= (async () => {
    const base = secret("SESSION_SECRET");
    if (!base) throw new Error("SESSION_SECRET is not set.");
    return createAuth(await deriveSecret(base));
  })();
  return instance;
}

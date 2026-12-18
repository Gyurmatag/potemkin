import { env } from "cloudflare:workers";
import { loginCodeText } from "./login-code-email-text";
import { LOGIN_CODE_HTML } from "./login-code.generated";

/** The sender: shiwa.io is onboarded to Cloudflare Email Sending (wrangler email sending list, 2026-12-18). */
export const LOGIN_SENDER = { email: "login@shiwa.io", name: "Potemkin" } as const;

type EmailBinding = {
  send(message: {
    to: string;
    from: { email: string; name: string };
    subject: string;
    html: string;
    text: string;
  }): Promise<{ messageId: string }>;
};

/**
 * Sends the login code through the Workers `send_email` binding (EMAIL). The HTML is the React Email
 * template, rendered at build time (scripts/build-emails.mjs); only the six digits are filled in here.
 * In `vite dev` the binding is simulated by Cloudflare and the email is printed to the dev log.
 * https://developers.cloudflare.com/email-service/api/send-emails/workers-api/ (read 2026-12-18)
 */
export async function sendLoginCode(to: string, code: string, minutes: number): Promise<string> {
  if (!/^\d{4,10}$/.test(code)) throw new Error("A login code is digits only.");
  const binding = (env as unknown as Record<string, unknown>).EMAIL as EmailBinding | undefined;
  if (!binding) throw new Error("The EMAIL binding is not configured.");
  const result = await binding.send({
    to,
    from: { ...LOGIN_SENDER },
    subject: `${code} is your Potemkin login code`,
    html: LOGIN_CODE_HTML.replaceAll("%%CODE%%", code),
    text: loginCodeText(code, minutes),
  });
  return result.messageId;
}

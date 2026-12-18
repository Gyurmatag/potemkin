import { currentSession } from "@/lib/session";

/**
 * Console pages require the signed session cookie (CONSOLE_PASSCODE login at /login). A missing
 * SESSION_SECRET (an offline preview) counts as signed out instead of a server error.
 */
export async function consoleSignedIn(): Promise<boolean> {
  try {
    return (await currentSession()) !== null;
  } catch {
    return false;
  }
}

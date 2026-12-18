import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";

/** Drizzle over the D1 binding. Call it per request; it is cheap. */
export function getDb() {
  return drizzle(env.DB);
}

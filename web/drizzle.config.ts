import { defineConfig } from "drizzle-kit";

/**
 * drizzle-kit only generates SQL here. `cf d1 migrations apply` applies it,
 * locally and remotely, and records it in the d1_migrations table.
 */
export default defineConfig({
  dialect: "sqlite",
  schema: ["./db/schema.ts", "./db/auth-schema.ts", "./db/keys-schema.ts"],
  out: "./migrations",
});

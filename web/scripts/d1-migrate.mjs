// Applies Drizzle migrations to D1 with the cf CLI. The database id is read from cloudflare.config.ts
// (setup.sh writes it there); `cf d1 migrations apply` accepts only ids, not names.
// https://developers.cloudflare.com/d1/reference/migrations/ (read 2026-12-18)
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const target = process.argv[2];
if (target !== "--local" && target !== "--remote") {
  console.error("Usage: node scripts/d1-migrate.mjs --local|--remote");
  process.exit(2);
}
const id = /const D1_DATABASE_ID = "([^"]*)";/.exec(readFileSync("cloudflare.config.ts", "utf8"))?.[1];
if (!id) {
  console.error("D1_DATABASE_ID is empty in cloudflare.config.ts. Run ./setup.sh first.");
  process.exit(1);
}
if (!existsSync("migrations")) {
  console.log("No migrations yet (db/schema.ts is empty). Nothing to apply.");
  process.exit(0);
}
const args = ["cf", "d1", "migrations", "apply", id, "--dir", "migrations", "--pattern", "migrations/*/migration.sql"];
if (target === "--local") args.push("--local");
const result = spawnSync("npx", args, { stdio: "inherit" });
process.exit(result.status ?? 1);

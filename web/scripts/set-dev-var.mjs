// Sets one key in .dev.vars without echoing it. The value comes from the DEV_VAR_VALUE environment
// variable (never from argv, which other users can see in the process list).
import { chmodSync, readFileSync, writeFileSync } from "node:fs";

const key = process.argv[2];
const value = process.env.DEV_VAR_VALUE ?? "";
if (!/^[A-Z][A-Z0-9_]*$/.test(key ?? "") || /[\r\n]/.test(value)) {
  console.error("Usage: DEV_VAR_VALUE=... node scripts/set-dev-var.mjs KEY (single-line value)");
  process.exit(2);
}
const lines = readFileSync(".dev.vars", "utf8").split("\n");
const index = lines.findIndex((line) => line.startsWith(`${key}=`));
if (index >= 0) lines[index] = `${key}=${value}`;
else lines.splice(lines.at(-1) === "" ? lines.length - 1 : lines.length, 0, `${key}=${value}`);
writeFileSync(".dev.vars", lines.join("\n"), { mode: 0o600 });
chmodSync(".dev.vars", 0o600);

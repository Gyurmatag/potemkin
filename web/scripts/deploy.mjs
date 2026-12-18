// Build and deploy with only the non-empty secrets from .dev.vars.
// `cf deploy --secrets-file` lists (and would upload) every key in the file, empty ones included,
// so an empty optional key is left out here. cloudflare.config.ts declares an optional secret only
// when it has a value, so the build and this file always agree. Secrets already on Cloudflare stay.
// The temporary file is private (0600) and removed afterwards. Extra args go to `cf deploy`.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const lines = readFileSync(".dev.vars", "utf8")
  .split(/\r?\n/)
  .filter((line) => /^[A-Z][A-Z0-9_]*=\S/.test(line));
const dir = mkdtempSync(join(tmpdir(), "deploy-secrets-"));
const file = join(dir, "secrets.env");
try {
  writeFileSync(file, `${lines.join("\n")}\n`, { mode: 0o600 });
  console.log(`Secrets to upload: ${lines.map((line) => line.split("=")[0]).join(", ")}`);
  const run = (args) => {
    const result = spawnSync("npx", args, { stdio: "inherit" });
    if (result.status !== 0) process.exit(result.status ?? 1);
  };
  run(["vite", "build"]);
  run(["cf", "deploy", "--prebuilt", "--secrets-file", file, ...process.argv.slice(2)]);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

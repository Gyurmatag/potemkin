// Builds web/.dev.vars from the repo root's .dev.vars and fuji-wallets.dev.vars without printing a
// value. Only the secret names that cloudflare.config.ts declares are copied (`cf deploy
// --secrets-file` uploads every key in the file). Rules (cursor/01-skeleton.md step 0.5):
// - SESSION_SECRET already in web/.dev.vars is kept (CONSOLE_PASSCODE comes from the root file);
// - an empty value never overwrites an existing one;
// - every other line of web/.dev.vars stays as it is. The file stays 0600.
// Usage (from web/): node scripts/merge-dev-vars.mjs
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";

const config = readFileSync("cloudflare.config.ts", "utf8");
const listOf = (name) => {
  const body = new RegExp(`const ${name} = \\[([^\\]]*)\\]`).exec(config)?.[1] ?? "";
  return [...body.matchAll(/"([A-Z][A-Z0-9_]*)"/g)].map((match) => match[1]);
};
const declared = [...listOf("REQUIRED_SECRETS"), ...listOf("OPTIONAL_SECRETS")];
if (declared.length === 0) throw new Error("No secret names found in cloudflare.config.ts.");
// Potemkin: CONSOLE_PASSCODE comes from the root .dev.vars (pre-generated, never regenerated: AGENTS.md);
// only SESSION_SECRET (from the base setup.sh) is kept from web/.dev.vars.
const keep = new Set(["SESSION_SECRET"]);

const parse = (file) => {
  const values = new Map();
  if (!existsSync(file)) return values;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
    if (match) values.set(match[1], match[2].trim());
  }
  return values;
};
const sources = [parse("../.dev.vars"), parse("../fuji-wallets.dev.vars")];

const target = ".dev.vars";
const lines = existsSync(target) ? readFileSync(target, "utf8").split("\n") : [];
const indexOf = (key) => lines.findIndex((line) => line.startsWith(`${key}=`));
const current = (key) => {
  const index = indexOf(key);
  return index >= 0 ? lines[index].slice(key.length + 1).trim() : "";
};

const report = { set: [], kept: [], missing: [] };
for (const key of declared) {
  const incoming = sources.map((source) => source.get(key) ?? "").find((value) => value !== "") ?? "";
  const existing = current(key);
  if (existing !== "" && (keep.has(key) || incoming === "")) {
    report.kept.push(key);
    continue;
  }
  if (incoming === "") {
    report.missing.push(key);
    if (indexOf(key) < 0) lines.splice(lines.at(-1) === "" ? lines.length - 1 : lines.length, 0, `${key}=`);
    continue;
  }
  if (/[\r\n]/.test(incoming)) throw new Error(`${key} has a multi-line value.`);
  const index = indexOf(key);
  if (index >= 0) lines[index] = `${key}=${incoming}`;
  else lines.splice(lines.at(-1) === "" ? lines.length - 1 : lines.length, 0, `${key}=${incoming}`);
  report.set.push(key);
}
writeFileSync(target, lines.join("\n"), { mode: 0o600 });
chmodSync(target, 0o600);
console.log(`set from root files: ${report.set.join(", ") || "-"}`);
console.log(`kept as they were:   ${report.kept.join(", ") || "-"}`);
console.log(`still empty:         ${report.missing.join(", ") || "-"}`);

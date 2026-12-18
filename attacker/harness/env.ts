import { readFileSync } from "node:fs";

/**
 * Reads only the named keys from a KEY=VALUE file (the runner's token from the gitignored .dev.vars).
 * Every other line, including keys we must never hold, is skipped without being stored.
 */
export function readEnvKeys<K extends string>(path: string, keys: readonly K[]): Partial<Record<K, string>> {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return {};
  }
  const out: Partial<Record<K, string>> = {};
  for (const line of text.split(/\r?\n/)) {
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const name = line.slice(0, eq).trim() as K;
    if (!keys.includes(name)) continue;
    let value = line.slice(eq + 1).trim();
    if (value.length >= 2 && (value[0] === '"' || value[0] === "'") && value.at(-1) === value[0]) value = value.slice(1, -1);
    out[name] = value;
  }
  return out;
}

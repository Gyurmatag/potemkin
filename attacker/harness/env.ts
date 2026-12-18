import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Loads KEY=VALUE lines from a gitignored env file (no dependency on dotenv). */
export function loadEnvFile(path: string): Record<string, string> {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return {};
  }
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

export function mergeEnv(...maps: Record<string, string>[]): Record<string, string> {
  return Object.assign({}, ...maps, process.env as Record<string, string>);
}

export function repoRootFromAttacker(): string {
  return resolve(import.meta.dirname, "../..");
}
#!/usr/bin/env node
// One real end-to-end measurement of the village (task 06): refillPool + assign (from the pool and
// cold) + proxy + release, running the Worker's own lib/village and lib/daytona code in Node against
// the real Daytona API. Cleans up every sandbox it created, then lists app=potemkin sandboxes.
// Prints timings and states only: never the API key, a preview URL or a preview token.
// Usage (from the repo root): node decoy/scripts/measure.mjs
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const web = resolve(root, "web");
const { build } = await import(pathToFileURL(resolve(web, "node_modules/rolldown/dist/index.mjs")).href);

// The key from the root .dev.vars, into this process only.
const vars = readFileSync(resolve(root, ".dev.vars"), "utf8");
const key = /^DAYTONA_API_KEY=(.+)$/m.exec(vars)?.[1]?.trim().replace(/^["']|["']$/g, "");
if (!key) throw new Error("DAYTONA_API_KEY is not set in .dev.vars");
process.env.DAYTONA_API_KEY = key;

const outDir = process.env.MEASURE_OUT_DIR ?? resolve(root, "decoy/dist");
const outFile = resolve(outDir, "measure.bundle.mjs");
const shims = {
  "cloudflare:workers": resolve(here, "shims/cloudflare-workers.ts"),
  "@/lib/ai/model": resolve(here, "shims/ai-model.ts"),
};
await build({
  input: resolve(here, "measure.ts"),
  platform: "node",
  external: [/^node:/],
  resolve: { modules: [resolve(web, "node_modules")], alias: { "@": web } },
  tsconfig: false,
  logLevel: "warn",
  plugins: [{ name: "village-shims", resolveId: (id) => shims[id] ?? null }],
  output: { file: outFile, format: "esm" },
});
await import(pathToFileURL(outFile).href);

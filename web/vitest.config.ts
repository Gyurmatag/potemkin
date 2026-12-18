import { defineConfig } from "vitest/config";

// Unit tests run in plain Node. This file takes priority over vite.config.ts, so the vinext and
// Cloudflare plugins are not loaded for tests.
export default defineConfig({
  // Component render tests (.tsx imports) need the automatic JSX runtime.
  oxc: { jsx: { runtime: "automatic" } },
  resolve: { alias: { "@": new URL(".", import.meta.url).pathname } },
  test: { environment: "node", include: ["tests/**/*.test.ts"] },
});

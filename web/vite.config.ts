import { defineConfig } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  // Agent worktrees are other checkouts: editing them must not reload this dev server.
  // https://vite.dev/config/server-options#server-watch
  server: { watch: { ignored: ["**/.claude/worktrees/**", "**/.cursor/worktrees/**"] } },
  plugins: [
    vinext(),
    cloudflare({
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
  ],
});

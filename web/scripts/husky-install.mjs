// Installs the pre-commit hook when the app sits in a git repository. The app lives in web/, the git
// root is its parent, so husky is pointed at web/.husky from the root (husky docs: "Project not in
// git root directory"). Before `git init` this is a no-op, so `npm install` never fails.
// https://typicode.github.io/husky/how-to.html (read 2026-12-18)
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join, relative } from "node:path";

if (process.env.CI) process.exit(0);
const root = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" });
if (root.status !== 0) {
  console.log("husky: no git repository yet, hook not installed (run npm install again after git init).");
  process.exit(0);
}
const top = root.stdout.trim();
const web = fileURLToPath(new URL("..", import.meta.url));
const hooks = relative(top, join(web, ".husky")) || ".husky";
// husky lives in web/node_modules, so call its binary directly (npx from the root would not find it).
const result = spawnSync(join(web, "node_modules", ".bin", "husky"), [hooks], { cwd: top, stdio: "inherit" });
process.exit(result.status ?? 0);

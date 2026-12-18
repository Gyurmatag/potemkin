#!/usr/bin/env bash
# Grok Build runs this in every new worktree. The path in worktrees.json is relative to .cursor/worktrees.json
# (docs: https://docs.grok.com/build/agents-window/configuration/worktrees, read 2026-12-18).
# The docs use ROOT_WORKTREE_PATH for the main checkout in every example; fall back to git if it is unset.
# Tolerates worktrees created before web/, decoy/, attacker/ or contracts/ exist.
set -euo pipefail
ROOT="${ROOT_WORKTREE_PATH:-$(cd "$(git rev-parse --git-common-dir)/.." && pwd)}"
cd "$(git rev-parse --show-toplevel)"

for f in fuji-wallets.dev.vars .dev.vars; do
  if [ -f "$ROOT/$f" ]; then cp "$ROOT/$f" "./$f"; fi
done
if [ -f "$ROOT/docs/CTF-SOLUTION.md" ]; then cp "$ROOT/docs/CTF-SOLUTION.md" docs/CTF-SOLUTION.md; fi

for d in web decoy attacker; do
  if [ -f "$d/package.json" ]; then
    if [ -f "$ROOT/$d/.dev.vars" ]; then cp "$ROOT/$d/.dev.vars" "$d/.dev.vars"; fi
    (cd "$d" && npm ci --prefer-offline --no-audit --no-fund)
  fi
done

if [ -f contracts/foundry.toml ]; then
  (cd contracts && forge build)
fi

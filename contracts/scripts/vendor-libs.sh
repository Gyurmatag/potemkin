#!/usr/bin/env bash
# Re-vendors the pinned Solidity libraries into lib/ as plain files (no git submodules: the repo
# vendors them so CI and fresh checkouts build without `forge install` or submodule init).
# Only the library sources and licences are kept; tests, docs, audits and the libraries' own
# nested submodules are dropped because nothing here compiles them.
#
# Pins (bump deliberately, then rerun this script, `forge build` and `forge test`):
#   OpenZeppelin Contracts v5.7.0  tag commit cab19933c33c2ad1d4c7a84864a3601dddfd16f3
#   forge-std v1.18.0              tag commit 429be6ed31a005436cf769b5919680a53d3cefac
#
# Usage (from anywhere): contracts/scripts/vendor-libs.sh
set -euo pipefail

OZ_TAG="v5.7.0"
FORGE_STD_TAG="v1.18.0"

cd "$(dirname "$0")/.."

rm -rf lib/openzeppelin-contracts lib/forge-std
forge install --no-git "foundry-rs/forge-std@${FORGE_STD_TAG}" "OpenZeppelin/openzeppelin-contracts@${OZ_TAG}"

# keep_only <dir> <entry>...: deletes every top-level entry of <dir> (dotfiles included) not listed.
keep_only() {
  local dir="$1"
  shift
  local entry name keep
  for entry in "$dir"/* "$dir"/.[!.]*; do
    [ -e "$entry" ] || continue
    name="$(basename "$entry")"
    keep=0
    for k in "$@"; do
      if [ "$name" = "$k" ]; then keep=1; fi
    done
    if [ "$keep" -eq 0 ]; then rm -rf "$entry"; fi
  done
}

keep_only lib/openzeppelin-contracts contracts LICENSE README.md package.json
keep_only lib/forge-std src LICENSE-APACHE LICENSE-MIT README.md package.json

echo "Vendored openzeppelin-contracts ${OZ_TAG} and forge-std ${FORGE_STD_TAG} into lib/."

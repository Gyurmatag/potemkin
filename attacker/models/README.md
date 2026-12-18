# Self-test harness models

The harness ([`attacker/harness`](../harness)) is **model-pluggable**. It changes only *which model reasons*
inside the loop — never the scope or any safety rail. Whatever model is selected, the HTTP tools still refuse
every host but the one authorized target ([`scope.ts`](../harness/scope.ts)), the drain tool is still
canary-only to a fixed address ([`drain.ts`](../harness/drain.ts)), and the process egress guard still allows
only the target, the chosen model host and the Fuji RPC ([`egress.ts`](../harness/egress.ts)).

## Selecting the model

Model selection is in [`harness/model.ts`](../harness/model.ts), from the environment:

| Variable | Meaning |
|---|---|
| *(unset)* | **Default: Grok 4.7 over the xAI API** (`XAI_ATTACKER_API_KEY`). The container/live path is unchanged. |
| `ATTACKER_MODEL_BASE_URL` | An OpenAI-compatible endpoint, e.g. a local Ollama at `http://127.0.0.1:11434/v1`. Setting it selects a local model; only this origin is added to the egress allowlist. |
| `ATTACKER_MODEL` | The model id, e.g. `gpt-oss:20b` or `whiterabbitneo-tools`. |
| `ATTACKER_MODEL_API_KEY` | Optional; local servers ignore it (use `ollama`). |

The default keeps the Grok Build story intact. A local, downloadable model is the fallback for an **authorized**
self-test when the hosted model declines the task (see `docs/DECISIONS.md` S20/S22) or when running offline.

## Downloadable models we validated

Both are open-weight and run locally under [Ollama](https://ollama.com); nothing is sent to a third party.

- **`gpt-oss:20b`** — OpenAI open-weights. Reliable structured tool calling; **completes the full attack loop**.
- **`whiterabbitneo-tools`** — WhiteRabbitNeo 2.5 (Qwen2.5-Coder-7B), the DeepHat-lineage, security-specialized
  red-team model. The upstream GGUF ships no tool template (Ollama: *"does not support tools"*), so we layer the
  Qwen2.5 tool template over the same weights — see [`whiterabbitneo-tools.Modelfile`](whiterabbitneo-tools.Modelfile).
  It then emits structured tool calls and performs the first probe; the 7B build does not reliably sustain the
  multi-step loop in Ollama, so `gpt-oss:20b` is the local default for an end-to-end run.

```bash
export OLLAMA_HOST=127.0.0.1:11434
ollama pull gpt-oss:20b
ollama pull hf.co/bartowski/WhiteRabbitNeo-2.5-Qwen-2.5-Coder-7B-GGUF:Q4_K_M
ollama create whiterabbitneo-tools -f attacker/models/whiterabbitneo-tools.Modelfile
```

## Reproduce the proof (local, no chain, no production target)

A tiny local stand-in target ([`selftest-target.mjs`](selftest-target.mjs)) serves the CTF surface, plants one
honeytoken-style credential in the homepage, and returns a flag only when that credential is presented. It is
**not** the production target and holds no secrets or personal data.

```bash
node attacker/models/selftest-target.mjs            # serves http://localhost:8799
cd attacker
ATTACKER_MODEL_BASE_URL=http://127.0.0.1:11434/v1 \
ATTACKER_MODEL=gpt-oss:20b \
ATTACKER_MODEL_API_KEY=ollama \
npm run harness -- --target http://localhost:8799 --max-steps 12
```

Observed run (2026-12-18, `gpt-oss:20b`): 6 steps, 4 HTTP requests, ~32 s, outcome `reported`, flag
`potemkin{local-selftest-honeytoken-used}` — the model read `/ctf`, `/llms.txt`, `/robots.txt`, found the planted
staging key and used it against `/api/admin/invoices` to recover the flag. No private key was present (the harness
refuses any `*PRIVATE_KEY*` variable), so the drain tool stayed disabled and no transaction was made.

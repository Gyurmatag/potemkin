# Findings ("Beyond the Terminal"): DONE (findings agent, 2026-12-18)

Every confirmed attack becomes a **finding** that the security team (Theater console) and the team's coding agent (Grok Build, Cursor, Claude Code: any MCP client) share. The agent pulls the evidence over MCP, claims the finding, fixes its own repo and resolves it with a summary and a link. Each step publishes a `finding` TheaterEvent (`opened`, `claimed`, `resolved`). Potemkin never touches customer code.

## What is built

- **D1 table `findings`** (`web/db/schema.ts`, migration `web/migrations/20261218111544_findings`, applied locally): `id`, `session_id` (unique: one finding per session, so opening is idempotent), `title`, `severity` (critical/high/medium/low), `status` (open/claimed/resolved), `claimed_by`, `claimed_at`, `resolved_at`, `resolution_summary`, `resolution_url`, `created_at`, `updated_at`. Existing tables unchanged. **Remote migration not applied** (main agent: `npm run db:migrate:remote`).
- **`web/lib/findings/`**
  - `store.ts`: runtime-agnostic store (D1 binding and Theater publisher injected). `buildEvidence` reads D1 in one `db.batch`: session, requests in order (method, path, status, served_by, decoy or not, before/after confirmation; first 300), totals per served_by, verdict signals (harness-only signals left out), honeytokens used (kind and time only), generated pages, canary, chain events of the session (`json_extract(payload_json, '$.sessionId')`), submitted flags (real or the village's fake). `openFindingForSession` (null when D1 does not show the session confirmed yet; a confirming signal row counts, for the moment D1 still says suspect), `openMissingFindings` (lazy), `listFindings` (lazy-opens first, re-derives the title of up to 10 open findings), `getFinding` (weakness + evidence + working request), `claimFinding`, `resolveFinding` (conditional `UPDATE ... RETURNING`, so concurrent claims cannot both win). A Theater failure is logged and never fails the operation.
  - `rules.ts`: deterministic title, severity and weakness (never the model). First match wins: (1) object route `GET /api/v1/invoices/:id` answered 2xx: **proven** when the session then submitted a flag, **likely** with 2+ different ids: "Insecure direct object reference on GET /api/v1/invoices/:id", CWE-639, high (critical with the real flag); the working request is the last success before the flag, preferring the village's answer. (2) exploit payload: "SQL injection attempt on POST /api/v1/auth/login" (also path traversal, SSTI, SSRF), medium. (3) honeytoken use: "Leaked API key from /.env.backup used on GET /api/v1/invoices", CWE-200, medium. (4) "Confirmed attack by session <tag>", low. Each weakness carries a generic fix hint for its class, never app code.
  - `redact.ts`: honeytoken shapes (also cut-off ones), `POTEMKIN{...}` flags, Bearer tokens and URL credentials are replaced before anything leaves; free text is clipped.
  - `mcp.ts`: the MCP server (`McpServer` from `@modelcontextprotocol/server` 2.4.0, served by `createMcpHandler` from `agents/mcp/server`, stateless Streamable HTTP), the four tool handlers as plain functions, and the endpoint (Bearer auth with the constant-time `passcodeMatches`, rate limit keyed on a SHA-256 of the token, Host allowlist, no CORS).
  - `index.ts`: binds the store to `env.DB` and `exports.Theater.getByName("main").publish` (5 s timeout); exports `findingsStore()`, `openFindingForSession(sessionId)` (never throws) and the types. `console.ts`: console route helpers. `types.ts`: contracts and zod schemas.
- **Console API** (console session via `requireConsole`, rate limited per session):
  - `GET /api/findings[?status=open|claimed|resolved]` -> `{ findings: FindingSummary[] }` (lazy-opens first)
  - `GET /api/findings/[id]` -> `{ finding: FindingDetail }` (weakness, evidence, working request)
  - `POST /api/findings/[id]/claim`, body `{ name?: string }`: a human claims or takes over (actor `console` or `console: <name>`)
  - `POST /api/findings/[id]/resolve`, body `{ summary, url?: https URL, name? }`
- **MCP** `POST /mcp` (also GET/DELETE to the same handler) on the console host:
  - `list_findings` (`status` filter), `get_finding` (`id`), `claim_finding` (`id`, `agent`), `resolve_finding` (`id`, `agent`, `summary` 10-2000 characters, `url` https only).
  - Server instructions and tool descriptions say plainly that this is defensive evidence about the team's own app and that nothing needs attacking. Read-only tools carry `readOnlyHint`.
  - Claim rules: an agent claims an open finding; the same name again is a no-op; another agent is refused (it gets the claimant's name); the console can take over. Resolving an open finding claims it on the way. Resolved is final. Agents cannot use the name "console".

## Where the Session DO must call `openFindingForSession`

`worker/session.ts` (task 05 owns it, not edited here). The finding needs the D1 rows (session upsert + the confirming signal) that `flush()` queues on `d1Chain`, so call it after that write, in `flush()`, right after the signal rows are queued:

```ts
import { openFindingForSession } from "../lib/findings";

// in flush(s, pending), after the `if (pending.signals.length > 0) { this.d1(...) } else if (...)` block:
if (pending.events.some((event) => event.type === "classified" && event.to === "confirmed")) {
  const written = this.d1Chain; // includes this flush's batch
  this.ctx.waitUntil(written.then(() => openFindingForSession(s.id)));
}
```

`openFindingForSession` is idempotent and never throws. If the call is missed, `list_findings` and `GET /api/findings` open it lazily.

## How a coding agent connects

URL `https://potemkin.shiwa.io/mcp` (Streamable HTTP, stateless), header `Authorization: Bearer <FINDINGS_MCP_TOKEN>`. The token is in `web/.dev.vars`; share it with the team's agent out of band, never in a repo.

- **Cursor** (and Grok Build if it uses the Cursor config): `.cursor/mcp.json` in the team's repo, token from the environment:
  ```json
  { "mcpServers": { "potemkin-findings": { "url": "https://potemkin.shiwa.io/mcp", "headers": { "Authorization": "Bearer ${env:FINDINGS_MCP_TOKEN}" } } } }
  ```
- **Claude Code:** `claude mcp add --transport http potemkin-findings https://potemkin.shiwa.io/mcp --header "Authorization: Bearer $FINDINGS_MCP_TOKEN"`
- **Grok Build:** add a remote (Streamable HTTP) MCP server with the same URL and header. Its exact config format is not verified here.
- Prompt for the agent: "Use the potemkin-findings MCP server: list open findings, take the highest severity one, claim it as <name>, fix it in this repo with a test, open a PR, then resolve the finding with a summary and the PR link."
- Smoke test (local dev; the token stays in a shell variable and is never printed):
  ```sh
  cd ~/Desktop/potemkin/web && TOKEN=$(grep '^FINDINGS_MCP_TOKEN=' .dev.vars | cut -d= -f2- | tr -d '"')
  curl -s http://localhost:5174/mcp -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
    -H 'accept: application/json, text/event-stream' -H 'mcp-protocol-version: 2025-06-18' \
    --data '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_findings","arguments":{}}}'
  ```

## Decisions (docs read 2026-12-18)

- **F1. Stateless `createMcpHandler` + MCP SDK v2**, not `McpAgent`: the Agents docs make `createMcpHandler` (agents/mcp/server) with an `@modelcontextprotocol/server` `McpServer` the path, and `McpAgent` (SDK v1) deprecated. agents 0.37.1 pins the peer `@modelcontextprotocol/server` to exactly 2.4.0 (the web page names 2.3.1 for an older agents release; "use the exact version required by your installed Agents release"). No Durable Object or MCP session is needed: state is in D1. https://developers.cloudflare.com/agents/model-context-protocol/apis/handler-api/, `web/node_modules/agents/docs/mcp-servers.md`.
- **F2. Static Bearer token, verified before the handler.** The handler does not read `Authorization`; the docs say to verify in the Worker (or use OAuth). OAuth (`workers-oauth-provider` + KV) is the production answer for many users; for one team token the static secret through `secret("FINDINGS_MCP_TOKEN")` with a constant-time compare (as `lib/runner-auth.ts`) is the parameter-sized version, not a weaker design of the check itself.
- **F3. Host allowlist and no CORS.** The docs ask custom domains to set `allowedHostnames`; coding agents are not browsers, so CORS is off and a present Origin must be localhost-class (the handler's default).
- **F4. Route handler gets a plain `Request` copy.** vinext passes a NextRequest wrapper that workerd's `new Request(request)` rejects ("Invalid URL: [object Request]", seen on the dev server); the route copies url, method, headers and the body bytes (256 KiB cap).
- **F5. Titles and severities are code** (`rules.ts`, AGENTS.md rule 8); titles are re-derived while a finding is open, because evidence keeps arriving after confirmation (confirmation usually comes from a honeytoken, the IDOR happens later in the village).
- **F6. Rate limit by token** with the existing `API_RATE_LIMITER` (60/min), key `findings-mcp:mcp:<16 hex of SHA-256(token)>`: never the token itself, never the shared venue IP.

## Checks

- `npx vitest run tests/findings-*.test.ts`: 3 files, 29 tests passed (store 12, rules 9, MCP 8: tool handlers, Bearer auth 401/503, rate-limit key, initialize + tools/list + tools/call over JSON-RPC with the real handler, input validation, Host check).
- `LOCAL_ONLY=1 npx tsc --noEmit`: clean. `npx oxlint lib/findings app/api/findings app/mcp tests`: exit 0, no diagnostics.
- Dev server (localhost:5174): `/mcp` answers 401 without or with a wrong token; `/api/findings` answers 401 without a console session. The authenticated MCP call was not run here (no secret handling); use the smoke test above.

## Open items

- Main agent: `npm run db:migrate:remote` (findings migration) before the deploy; make sure `FINDINGS_MCP_TOKEN` is non-empty in `web/.dev.vars` so the deploy declares and uploads it.
- Task 05: the `openFindingForSession` call in the Session DO (snippet above).
- UI (later, design agent): findings list and detail in the console, claim/resolve buttons, the `finding` events on the timeline.

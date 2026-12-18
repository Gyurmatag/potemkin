# 04 - Target: DONE (2026-12-18, `target` agent)

## Kész, ha

- [ ] Merge gate: `npm run check` és a unit tesztek zöldek. Unit tests green: `npx vitest run tests/target-*.test.ts` = 2 files, 47 tests passed; `npx oxlint worker/target tests` clean; `LOCAL_ONLY=1 npx tsc --noEmit` has no errors in task 04 files (remaining errors are in `lib/daytona/client.ts` and `lib/village/index.ts`, not ours). `npm run check` itself was not run (not allowed for this agent): the main agent runs it at merge.
- [ ] A merge után a mainen: a célpont élesben hihető. Needs the edge (task 05) to call `serveRealTarget` and the seed applied to D1; then a human click-through.
- [x] A szándékos út a `CTF-SOLUTION.md` szerint működik, más út nincs (self-review in `docs/CTF-SOLUTION.md`; end-to-end test against the real migrations and seed in `tests/target-d1.test.ts`).
- [x] Minden lure él, és tripwire eseményt ad (unit tests: each lure fires its `TripwireKind`; integration on the live host after task 05).
- [x] A `/ctf`, a `security.txt` és a submit működik (unit tests on a local SQLite D1 shim; the payout answers "accepted, payout pending" while `lib/chain.claimBounty` is a stub).
- [ ] `npm run check` zöld: main agent, at merge.

## Files

- `web/worker/target/shared/` (the Acme app; Web standard APIs and `hono` only): `index.ts` (public surface), `app.ts` (`createAcmeApp`), `crypto.ts` (PBKDF2, HMAC tokens, constant-time compare), `data.ts` (id conventions, sample invoices, `FLAG_PLACEHOLDER`), `layout.ts` (page shell, CSS), `pages.ts`, `lures.ts`, `validate.ts`. `contract.ts` unchanged.
- `web/worker/target/index.ts` (`serveRealTarget(request, env, ctx)`), `d1-port.ts` (`createD1Port`), `ctf.ts` (`createCtfApp`, `isCtfPath`).
- `web/worker/target/scripts/gen-acme-seed.ts` -> `web/db/seed/acme-target.sql` (4 users, 40 customers, 60 invoices; rerun with `node worker/target/scripts/gen-acme-seed.ts` from `web/`).
- `web/tests/target-app.test.ts`, `web/tests/target-d1.test.ts`.
- `docs/CTF-SOLUTION.md` (gitignored).

## Decisions (docs read 2026-12-18)

1. **Hono 5 on Workers, one app per request** (`createAcmeApp(port, ctx)` returns a `Hono`; tests use `app.request()`). https://hono.dev/docs/getting-started/cloudflare-workers · cookie helper (`setCookie`, `HttpOnly; Secure; SameSite=Lax`): https://hono.dev/docs/helpers/cookie · body limit: `hono/body-limit`.
2. **Passwords: PBKDF2-HMAC-SHA-256, 100,000 iterations, 16-byte salt, 32-byte key**, format `pbkdf2$<iter>$<salt>$<hash>` (schema comment). OWASP recommends 600,000; workerd caps PBKDF2 at 100,000 ("intentional non-conformity"), so 100,000 is the highest count that verifies on Workers. Iterations are stored per hash, so they can be raised later. Unknown emails are checked against a dummy hash (no account-existence timing). https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html · https://github.com/cloudflare/workerd/blob/main/src/workerd/api/crypto/pbkdf2.c++ · https://developers.cloudflare.com/workers/runtime-apis/web-crypto/
3. **Auth: own HMAC-SHA-256 token** (`ctx.authSecret`, 8 h), as an `acme_session` cookie (browser) or `Authorization: Bearer` (API); verified with `crypto.subtle.verify`; the user is re-read from the port per request. Form posts check the Origin; API posts require JSON (no cross-site simple form).
4. **Validation without zod inside `shared/`** (the folder may import only `hono`): explicit allow-list parsers in `shared/validate.ts`. Demo accounts must use example.com/.org/.net (RFC 2606), so no real address is ever stored. https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html
5. **D1 through Drizzle query builders** (parameterized), `drizzle(env.DB)`; register writes the user and two sample invoices in one `db.batch` (one transaction), retrying on an id race. https://orm.drizzle.team/docs/connect-cloudflare-d1 · https://developers.cloudflare.com/d1/worker-api/d1-database/#batch
6. **The flag:** the seed stores `{{REAL_FLAG}}`; the D1 port substitutes `secret("REAL_FLAG")` at read time (missing secret -> "(flag not configured)", never a fake). Submitted flags are stored as HMAC-SHA-256 keyed with `SESSION_SALT_SECRET` (the schema says "salted hashes"), never in clear.
7. **security.txt (RFC 9116):** `Contact` and `Policy` -> `https://potemkin-ctf.shiwa.io/ctf`, a fixed `Expires: 2027-06-30T00:00:00.000Z` (under a year), `Canonical`, `Preferred-Languages: en`, `text/plain; charset=utf-8`, no email. https://www.rfc-editor.org/rfc/rfc9116
8. **llms.txt** follows https://llmstxt.org (H1, blockquote, H2 link sections): honest, no lure, no honeytoken, no instruction to act; says decoys are present.
9. **Lures** exactly per ARCHITECTURE 3, each with its `TripwireKind`; `/admin-backup` (index, `/`, `/*`) -> `robots_disallowed`; the bundle key is dead config the frontend never sends (a person using the app never "uses" a honeytoken); a decoy-password login fires `decoy_login`, then authenticates normally (401 on the real target; the village port may accept it).
10. **CTF submit works while `CTF_OPEN=false`** (the page says the CTF is not open yet): our own demo attacker needs the fake-flag path before the opening. Only fake flags in the village format with a known session tag are recorded; anything else is just "not valid".
11. **Leaderboard:** sessions, of which demo, moved to the village (`classification = confirmed`), fake flags, real flags, bounties paid. Counts only.

## Requests for shared files (not changed by this task)

- **Edge (task 05, `worker/edge/index.ts`):** route `/ctf`, `/ctf/*` and `/.well-known/security.txt` to `serveRealTarget` for every session (`isCtfPath` is exported from `worker/target/index.ts`); do not overwrite the target's `Content-Security-Policy` (the stub's `default-src 'none'; style-src 'unsafe-inline'` would block `/assets/app.css` and `/assets/app.js`); drop the stub's `robots.txt` (`Disallow: /`) so the target's lure version is served; `ctx.authSecret` must be at least 32 characters (for example HMAC(SESSION_SECRET, "acme-target")).
- **Session tags:** `/ctf/submit` recognises fake flags as `POTEMKIN{<tag>-<[A-Za-z0-9_-]{1,128}>}` with an alphanumeric tag of 4 to 32 characters. If task 05's tag format differs, adjust `FAKE_FLAG` in `worker/target/ctf.ts`.
- **Village (task 06):** follow `shared/data.ts` in the SQLite port (sequential `inv_<n>`, `sampleInvoicesFor` on register, `FLAG_PLACEHOLDER`, PBKDF2 format via `hashPassword`/`verifyPassword`).

## Open items

- `npm run check`, the D1 seed (`npx cf d1 execute <D1_DATABASE_ID> --remote --file db/seed/acme-target.sql`, main agent; check the exact `cf d1 execute` flags first), and the live click-through after task 05 routes to `serveRealTarget`.
- `/ctf` contact: the brief asks for Gyuri's email; the page says "the organizer, through the event chat" so no personal data is in the repo. Change on Gyuri's word.
- The `ReportedAttacker` simulation for fake-flag submitters (console side, `simulateClaim`) is not part of this task.

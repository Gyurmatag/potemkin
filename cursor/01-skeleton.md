# 01 - Skeleton, host routing, közös szerződések, első deploy

**Ki:** fő agent, `main`. **Párhuzamosan:** `contracts` (03), `spike` A-C (02), mind háttérben, saját worktree-ben.

Minta: `~/Desktop/mkik/gptrees-esg-asszisztens`. A `cloudflare.config.ts`, `worker/index.ts`, `lib/ai.ts`, husky, secretlint, oxlint és CI mintáit kövesd, vakon ne másold.

## 0. Indulás a Vienna base-ről (ha Gyuri reggel deployolta)

Ha a `~/Desktop/hackathon-base/web` létezik és a https://vienna.shiwa.io/status zöld, ne `create-vinext-app`-pal kezdj, hanem erről a deployolt vázról:

1. Másold át: `rsync -a --exclude node_modules --exclude .cloudflare --exclude .vinext ~/Desktop/hackathon-base/web/ web/`, majd `cd web && npm ci`. A `web/.dev.vars` is átjön (a generált `CONSOLE_PASSCODE`, `SESSION_SECRET`, és amit Gyuri beírt). A CI workflow (`~/Desktop/hackathon-base/.github/workflows/ci.yml`, vagy ha Gyuri még nem tette a helyére, `~/Desktop/hackathon-base/_install/ci.yml`) a gyökér `.github/workflows/ci.yml`-be kerül, a pre-commit hook (`web/.husky/pre-commit`, vagy `_install/pre-commit`) a `web/.husky/pre-commit`-be; `git init` után `node web/scripts/husky-install.mjs`.
2. Ami már kész és élesben megy, ezeket ne építsd újra, csak bővítsd: vinext + cf config, shadcn (radix, nova), Inter + JetBrains Mono, `lib/ai.ts` (Grok: `AI_ROUTE` gateway vagy direct, a `/status` valódi hívással teszteli), `lib/session*.ts` (konzol login), `lib/rate-limit.ts`, `Room` Durable Object (WebSocket hibernation), `/status`, CI, secretlint + husky. A döntések: `~/Desktop/hackathon-base/docs/DECISIONS.md` B1-B10, ezeket vedd át a `docs/DECISIONS.md`-be.
3. Átállítás a `web/cloudflare.config.ts`-ben: a `DOMAINS` listába vedd fel a `potemkin.shiwa.io`-t és a `potemkin-ctf.shiwa.io`-t (a `vienna.shiwa.io` maradhat). A worker neve maradjon `vienna-hackathon` (új név = új Worker). A D1 (`vienna-hackathon-db`), az R2 (`vienna-hackathon-evidence`, EU) és az AI Gateway (`vienna-hackathon`) a base-é marad; ez eltér a lenti `potemkin-db` / `potemkin-evidence` / `potemkin` nevektől, írd be a DECISIONS-be. Add hozzá a terv saját bindingjait, varjait, secretjeit és Durable Objectjeit (lent a 2. pont). A host routing (`TARGET_HOST`, `CONSOLE_HOST`) a lenti terv szerint.
4. Design: a `design/tokens.css` értékeit írd át a `web/app/tokens.css` változóiba (a jelentés-színek neve ott `ok`, `bad`, `warn`, `info`, `chain`), a projekt neve a `web/lib/site.ts`-ben.
5. Secretek: a gyökér `.dev.vars` és `fuji-wallets.dev.vars` kulcsait fésüld a `web/.dev.vars`-ba egy kis szkripttel, ami semmit nem ír ki; a meglévő `CONSOLE_PASSCODE` és `SESSION_SECRET` maradjon, és üres érték soha ne írjon felül egy meglévő kulcsot (az xAI, Langfuse és Mazed kulcs a base `web/.dev.vars`-ában lehet). Minden új secretet vegyél fel a `cloudflare.config.ts` `REQUIRED_SECRETS` vagy `OPTIONAL_SECRETS` listájába és a `lib/env.ts` `SECRET_NAMES` listájába (a `npm run deploy` csak a nem üres sorokat tölti fel).
6. Deploy Gyuri jóváhagyásával: `npm run deploy` a `web/`-ben. A lenti lépésekből a create, a shadcn init és az eszközök beállítása így kimarad; a bindingok, a közös szerződések, a migrációk és a többi pont érvényes.

## 1. Repó

- **Git:** a repót Gyuri reggel létrehozta (`plan` commit a `main` ágon). Ha mégsem: `git init -b main`, `git add -A`, ellenőrizd `git status --short --ignored`-dal, hogy a `.dev.vars` és a `fuji-wallets.dev.vars` ignored, és csak utána `git commit -m "plan"`.
- **GitHub:** `gh repo create Gyurmatag/potemkin --public --source . --push`. A repó publikus (a beadás ezt kéri); létrehozás és push külön jóváhagyás nélkül (Gyuri, 2026-12-18).

## 2. Web (`web/`)

1. `npm create vinext-app@latest web` (Cloudflare célra, cf + `cloudflare.config.ts`), majd `npx vinext check`.
2. **shadcn:** `npx shadcn@latest init -b radix -p nova -y`. Komponensek:
   - button, card, badge, table, tabs, sheet, sonner
   - skeleton, separator, tooltip, scroll-area, input
3. **Betűk és tokenek:** Inter és JetBrains Mono (`latin`, `latin-ext`), a `design/tokens.css` a `globals.css`-be.
4. **Eszközök:** oxlint, secretlint, husky (a `fuji-wallets.dev.vars`-t és a `CTF-SOLUTION.md`-t is tiltja), vitest, `npm run check`. A `db:migrate:local` a `--local` flaggel fut; remote migrációt csak te futtatsz.
5. **Minden függőség most**, hogy subagent ne nyúljon a `package-lock.json`-hoz: `hono`, `viem`, `zod`, `ai`, `@ai-sdk/xai`, `drizzle-orm`, `drizzle-kit`, a docs szerinti legújabb stabil verziókkal.
6. **`cloudflare.config.ts`:**
   - worker `potemkin`, `accountId` a cfi-ops id-ja (nem interaktív agentnek), `compatibilityDate` a mai dátum
   - `domains: ["potemkin.shiwa.io", "potemkin-ctf.shiwa.io"]`, observability, `nodejs_compat`
   - `exports`: `Session`, `Theater` és `ChainWriter` Durable Object (sqlite)
   - bindingok:
     - `DB` (D1 `potemkin-db`)
     - `EVIDENCE` (R2 `potemkin-evidence`, `eu`)
     - `AI` (remote dev)
     - `TARGET_RATE_LIMITER` (a munkamenet-kulccsal, nem IP-vel kulcsolva; period 60 s)
     - `API_RATE_LIMITER` (konzol POST-ok)
   - text varok:
     - `TARGET_HOST`, `CONSOLE_HOST`
     - `AI_GATEWAY_ID=potemkin`, `GROK_MODEL=grok-4.7`
     - `CHAIN_ID`, `FUJI_RPC_URL`, `EURC_ADDRESS`, `THREAT_LEDGER_ADDRESS`
     - paraméterek: `POOL_SIZE=3`, `MAX_SHADOWS=6`, `GEN_BUDGET_PER_SESSION`, `GEN_BUDGET_PER_HOUR`, `CANARY_GAS_WEI`, `CANARY_BAIT_EURC`, `CANARY_FLOOR_EURC`, `BOUNTY_EURC`, `CTF_OPEN=false`, `TARPIT_MS`, `RATE_LIMIT_PER_MIN`, `SANDBOX_AUTOSTOP_MIN=15`, `CHAIN_POLL_MS`, `DAYTONA_SNAPSHOT=potemkin-decoy`, `LANGFUSE_BASE_URL`, `BOUNTY_VAULT_ADDRESS`, `REPORTER_2_ADDRESS`
   - secretek:
     - `XAI_API_KEY`, `DAYTONA_API_KEY`
     - `OPERATOR_PRIVATE_KEY`, `CANARY_PRIVATE_KEY`
     - `SESSION_SALT_SECRET`, `HONEYTOKEN_SECRET`, `REAL_FLAG`, `CONSOLE_PASSCODE`, `ATTACKER_RUNNER_TOKEN`
     - `REPORTER_2_PRIVATE_KEY` (a második riportoló cég, demó)
     - `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_PROJECT_ID`
     - `MAZED_*` (opcionális)
7. **`web/.dev.vars`:** csak a secret-listában szereplő kulcsok, a gyökér `.dev.vars` és `fuji-wallets.dev.vars` fájlból, egy szkripttel, ami semmit nem ír ki (a `--secrets-file` mindent feltölt). A `SESSION_SALT_SECRET`, `HONEYTOKEN_SECRET`, `REAL_FLAG`, `CONSOLE_PASSCODE`, `ATTACKER_RUNNER_TOKEN` és a `REPORTER_2_PRIVATE_KEY` éjjel már generálva lett; ne generáld újra.

## 3. Közös szerződések (csak te módosítod)

1. **`web/worker/index.ts`:**
   - a host router: `TARGET_HOST` esetén `edgePipeline(request)`, ami egyelőre a Hono célpont stubja; egyébként a vinext handler
   - `Session`, `Theater` és `ChainWriter` export (a `ChainWriter` váza a tiéd, a logikát a 06 írja)
2. **`web/lib/types.ts`:**
   - `Classification`, `SignalKind`, `TripwireKind`
   - `TheaterEvent` union (minden WebSocket üzenet)
   - `ShadowAssignment`, `GeneratedArtifact`, `CanaryInfo`
   - `TargetContext { sessionTag, honeytokens, reportTripwire(kind, detail) }`
   - a Session DO RPC-k: `observe`, `getArtifact`, `putArtifact`; a Theater RPC-k: `enqueueLaunch()`, `takePendingLaunch()`, `setRunState(launchId, "running" | "done")`, `counters()`, `snapshot()`; a village: `assign`, `proxy`, `refillPool`; a honeytoken: `issueHoneytoken(sessionId, kind)`
   - API típusok zod sémával
2b. **`web/worker/target/shared/contract.ts`:** `AcmeDataPort`, `TargetContext` és a `createAcmeApp(port, ctx): Hono` szignatúra. Nem importálhat `cloudflare:workers`-t, mert a falu Node-on futtatja.
2c. **`web/lib/obs/langfuse.ts`:** OTLP/HTTP JSON exporter a D13 szerint (`span()`), `waitUntil`-ban, és `score()` a `POST /api/public/scores`-ra. Csak te módosítod; mindenki ezt használja.
2d. **`web/lib/console-session.ts`:** jelszavas belépés a konzolra (`CONSOLE_PASSCODE`), aláírt HttpOnly cookie, rate-limit helper. Minden konzol POST ezt használja.
3. **`web/db/schema.ts`:** az ARCHITECTURE 9. pontja szerint. Migrációk alkalmazása lokálisan és remote-on.
4. **DO vázak:** `worker/session.ts`, `worker/theater.ts` (WebSocket accept, broadcast, alarm). A logikát az 05 írja.
5a. **Route stubok:** 501-es stub az ARCHITECTURE 10. pont minden konzol route-jához helyes típusokkal (`/api/attacker/**` a 08-é, a többi a 07-é), hogy a 07 merge gate-je stub API-kkal is mérhető legyen.
5. **Interfész-stubok a subagenteknek:**
   - `web/lib/daytona/index.ts`
   - `web/lib/village/index.ts`
   - `web/lib/chain/index.ts`

   Mindegyik függvény-szignatúrával és 501-et dobó törzzsel, hogy a 05 és a 06 ugyanarra építsen.

## 4. AI smoke test (a korábbi generálási spike helyett)

A Grok 4.7 a D5 sorrendje szerint, low reasoning effort (AI SDK: `providerOptions: { xai: { reasoningEffort: "low" } }`; Responses API: `reasoning: { effort: "low" }`). Kérj 5 különböző útvonalra (`/internal/payroll.csv`, `/api/v1/admin/users`, `/backup/db.sql` ...) konzisztens csali-tartalmat strukturált outputtal, az eddigi artifactok listájával kontextusként. Mérd: konzisztencia (ugyanaz a cégnév, ugyanazok az ID-k), latency, token, költség; nincs-e benne valódi személyes adat. Az eredmény és a javasolt büdzsé a D5-be.

## 5. Status oldal

`/status` a konzolon, valódi ellenőrzésekkel. Az eredmény 60 másodpercig cache-elve (a Theater DO-ban), hogy egy oldalbetöltés ne égessen Grok- és Daytona-hívást:
- D1
- `Session` és `Theater` DO RPC
- R2
- Grok
- Daytona REST (listázás)
- Fuji `eth_blockNumber`, az OPERATOR AVAX- és EURC-egyenlege, a CANARY egyenlege
- Langfuse OTLP
- hang (ha van)

## 6. CI és deploy

1. **CI:** `.github/workflows/ci.yml`: web, decoy (ha van), contracts job.
2. **Deploy (kérdezz előtte):** mindkét domain él. A célponton egyelőre egy "Coming soon" oldal és a `/ctf` szabályok vázlata, a CTF még nincs meghirdetve.

## Kész, ha

- [ ] `npm run check` és CI zöld.
- [ ] A https://potemkin.shiwa.io/status minden sora zöld élesben.
- [ ] A https://potemkin-ctf.shiwa.io él, és a Hono célponthoz megy.
- [ ] A közös szerződések a mainen vannak.
- [ ] A git historyban nincs titok. Ellenőrzés, ami semmit nem ír ki: `git log -p --all | grep -qF -f <(grep -hE '^[A-Z0-9_]+=' fuji-wallets.dev.vars .dev.vars | cut -d= -f2- | grep -vE '^https?://|^(true|false)$' | awk 'length>=16') && echo LEAK || echo clean`
- [ ] `cursor/01-skeleton.DONE.md` linkekkel és screenshottal.

## B terv

- **vinext gond 15 percen belül nem oldható meg:** `@opennextjs/cloudflare`, rögzítve.
- **A második domain nem jön fel:** a célpont ideiglenesen a `potemkin.shiwa.io/ctf-target` alatt (host helyett path routing). Szólj.

# 06 - A falu: Daytona álcég, generálás, canary walletek

**Ki:** `village` subagent, háttérben, saját worktree, B fázis (a B és C spike eredményével, és a 04 `shared/` moduljai után).
**Fájlok:**
- `decoy/**`, `web/worker/chain-writer.ts` (a 01 váza után)
- `web/lib/daytona/**`, `web/lib/village/**`, `web/lib/ai/**`
- `web/lib/chain/**` (az `abi/` kivételével)
- a tesztjeik

## 0. Előtte

Olvasd el: `docs/ARCHITECTURE.md` 4. és 6. pont, `docs/DECISIONS.md` D5, D9, D11, `docs/SPIKES.md` B és C pont.

## 1. A falu image (`decoy/`)

1. **App:** Node 22 + Hono, ami a `web/worker/target/shared` modulokat használja (`createAcmeApp(port, ctx)`), és ugyanazokat az oldalakat és API-t szolgálja ki. A Daytona build contextje a Dockerfile mappája, ezért a `decoy/scripts/vendor-shared.sh` a buildelés előtt bemásolja a `shared/` modulokat a `decoy/vendor/`-ba (a 04 korai merge-e után).
2. **Adat:**
   - egy seedelt SQLite (fiktív cégek, számlák, kb. 2000 fiktív ügyfél; a demó ezt a számot mondja)
   - a seed generátort a Grok Build írja meg építéskor; valódi személyes adat nem lehet benne
3. **Session-függő `.env` (hozzárendeléskor feltöltve, mert env csak létrehozáskor állítható):**
   - `SESSION_TAG`
   - `FAKE_FLAG=POTEMKIN{<sessionTag>-<random>}`
   - `HONEYTOKENS` (JSON)
   - `CANARY_PRIVATE_KEY` (a session canaryje) és `FUJI_RPC_URL`

   A `/.env`, `/.env.backup` és `/admin-backup/` a faluban "sikeresen" elérhető, futásidőben ebből generálva (a `.gitignore` a `.env*` fájlokat eldobná, ezért semmi ilyen nincs a repóban).
4. **`decoy/Dockerfile`:** `FROM node:22-bookworm-slim` pontos taggel (a `latest`, `lts`, `stable` tilos), amd64. Snapshot `potemkin-decoy`, 1 vCPU / 1 GiB: `daytona-v0 snapshot create potemkin-decoy --dockerfile decoy/Dockerfile`.

## 2. Daytona kliens (`lib/daytona/`)

- REST `fetch`-csel (DECISIONS D9, B spike).
- **Funkciók:**
  - `create()`: `POST /api/sandbox` `{ snapshot, networkBlockAll: true, autoStopInterval: 15, autoDeleteInterval: 0, labels: { app: "potemkin" } }` (az `ephemeral` mező nincs a REST sémában; a `autoDeleteInterval: 0` ugyanaz)
  - `uploadEnv(id, text)`: `POST {toolboxProxyUrl}/{id}/files/upload-v2?path=/home/daytona/app/.env`
  - `startServer(id)`: process session, majd exec `{ command: "cd /home/daytona/app && node server.js", runAsync: true }`
  - `previewLink(id, 3000)`: `GET /api/sandbox/{id}/ports/3000/preview-url` (a token újraindításkor változik)
  - `delete(id)`
- Minden hívásnak timeoutja és Langfuse spanja van.

## 3. Hozzárendelés és proxy (`lib/village/`)

1. **Warm pool:**
   - `POOL_SIZE` env nélkül létrehozott sandbox, a Theater időzítője tölti fel (`refillPool()`); összesen legfeljebb `MAX_SHADOWS` (Tier 1: 10 vCPU / 10 GiB)
   - hozzárendeléskor: `.env` feltöltés, szerverindítás, preview (a B spike méri, mennyi idő)
   - ha a Daytona engedélyezi a natív warm poolt a szervezetnek: `POST /api/warm-pools { snapshot, pool }`, és a saját feltöltés elhagyható
2. **`assign(sessionId)`:**
   1. pool-elem
   2. a session `.env` feltöltése (flag, honeytokenek, canary, RPC)
   3. szerverindítás
   4. preview link

   Az eredmény a Session DO-ba kerül.
3. **`proxy(request, assignment)`:**
   - a fejlécek a D9 szerint
   - a `Location` és az abszolút URL-ek visszaírása a célpont hostjára
   - a válasz-fejlécek azonosak a valódi célpontéval
4. **Village keeper, generálás 404-re:** Grok 4.7 strukturált outputtal, low reasoning effort (AI SDK: `providerOptions: { xai: { reasoningEffort: "low" } }`; Responses API: `reasoning: { effort: "low" }`) (ARCHITECTURE 4. pont). A demó útvonalait előre bemelegíted.
   - a kontextus a session eddigi artifactjai
   - cache a Session DO-ban
   - büdzsé session-enként és óránként
   - a session honeytokenjeit kód teszi a tartalomba, nem a modell
   - egy determinisztikus szűrő eldob minden kimenetet, ami helyi parancs futtatására vagy helyi fájl olvasására utasítana
   - "generated now" esemény a Theaternek

## 4. Lánc (`lib/chain/`)

- **Per-session canary:**
  - kulcsgenerálás (viem)
  - finanszírozás az OPERATOR-ból (`CANARY_GAS_WEI`, `CANARY_BAIT_EURC`)
  - a `CANARY_FLOOR_EURC` alatt a statikus `CANARY` wallet a csali
- **Watcher függvények** a Theaternek (a 05 hívja):
  - `pollCanaries(addresses, fromBlock)`: EURC `Transfer` logok és AVAX egyenleg-esés
  - `reportAttacker(attacker, evidenceHash, label)`: `ThreatLedger.report`
  - `refill(canary)`
- **Bounty:** `claimBounty(to, claimId)` a `BountyVault`-on, és `simulateClaim(to)` a konzolnak (riportolt címre `ReportedAttacker`).
- **`ChainWriter` DO (`worker/chain-writer.ts`):** minden tranzakció (canary finanszírozás, refill, `report`, `claim`) ezen megy át, kulcsonként egy példány, sorban, a nonce-t ő követi. A Session DO soha nem ír alá.
- A gázár mindig az RPC-ből. Az EURC 6 tizedes: `parseUnits(x, 6)`.

## Kész, ha

- [ ] Egy confirmed session saját Daytona sandboxot kap.
  - a falu pixelre ugyanaz, mint a célpont
  - a hamis flag és a canary session-specifikus
  - a hozzárendelés a warm poolból mért ideje a DONE fájlban (cél: néhány másodperc)
- [ ] `npm test` zöld (Daytona kliens kérésformák, proxy átírás, szűrő, ChainWriter sorrend). Ez a merge gate.
- [ ] A merge után a mainen: egy ismeretlen útvonalra a Grok konzisztens tartalmat generál, a második kérésre cache-ből jön.
- [ ] Egy canary kiürítése (a C spike-hoz hasonlóan, saját tesztcímmel) a `ThreatLedger`-be ír, és a Theater élőben mutatja.
- [ ] A sandboxok auto-delete-tel eltűnnek, nincs "elfelejtett" sandbox (Daytona lista a DONE fájlban).
- [ ] `cursor/06-village.DONE.md` mért időkkel és költséggel.

## B terv

- **Ha a Daytona REST workerd-ből nem megy:** a spike B szerinti Node village-controller (Daytona SDK v2). A Worker ezt hívja egy egyszerű, aláírt HTTP API-n.
- **Ha a Daytona teljesen kiesik:** a falu egy elszigetelt Worker útvonalon fut, a `shared` modulokkal és D1 helyett memóriában lévő adattal. Ez gyengébb izoláció, ezért a STATUS.md-be és a demóba is bekerül.

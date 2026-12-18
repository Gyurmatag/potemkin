# 07 - Theater konzol

**Ki:** `console-ui` subagent, háttérben, saját worktree, B fázis.
**Fájlok:** `web/app/**` (konzol oldalak és olvasó API-k) a `web/app/api/voice/**` és `web/app/api/attacker/**` kivételével, `web/components/**` (a `ui/` kivételével), `web/hooks/**`. Konzol POST-ok a fő agent `lib/console-session.ts`-ével.

## 0. Előtte

Olvasd el: `design/DESIGN.md` 1. rész, `design/tokens.css`, `brief/DEMO.md`. Az `apple-design` és a Shiwaforce design skill betöltve. Referencia: `~/Desktop/mkik/gptrees-esg-asszisztens`.

## 1. Theater (`/`)

1. **Felső sor**, a `/api/metrics`-ből (D1, Theater, Langfuse):
   - **elöl a "támadó költsége" (`MetricsResponse.attackerCost`, a pitch fő száma, a16z keret a `brief/PITCH.md`-ben):** idő a faluban, csalik által kiszolgált kérések, valódi kérések a megerősítés után (`ok` színnel, ha 0), a saját támadónk tokenjei és dollárjai a védekezés költsége mellett; ami nem ismert, az "unknown", soha nem becsült szám
   - munkamenetek ma
   - ebből agent (suspect + confirmed)
   - a faluba terelt
   - átlagos idő a faluban
   - beküldött hamis flagek
   - a valódi flag állapota ("untouched" `ok` színnel)
   - elsült canary-k
2. **Bal oszlop, munkamenet-lista:**
   - minden munkamenet: státusz chip, harness-tipp ("heuristic" jelzéssel), kérésszám, utolsó aktivitás
   - új munkamenet finoman úszik be
3. **Jobb oszlop, a kiválasztott munkamenet idővonala:**
   - kérések (path mono betűvel, státusz, `real` vagy `village` vagy `generated`)
   - tripwire események indoklással
   - "Shadow created in Daytona" a sandbox id-val
   - "generated now" jelvény a Grok által most készült artifactoknál
   - lánc-chipek (canary kiürítés, ThreatLedger report, a `BountyVault` szimulált `claim`-jének `ReportedAttacker` revertje), rövidített hash-sel; a Snowtrace link a chipen
4. **Élő:** a Theater WebSocket (`/api/theater/ws`), snapshot csatlakozáskor, polling nélkül.
5. **"Launch an attacker" gomb** a fejlécben (a `POST /api/attacker/launch`-ot hívja, a 08 írja). Egy futás egyszerre; amíg fut, a gomb "Attack running" állapotú.
6. **Szabály-sor** a felső részen, egy tényszerű mondattal: "Sessions move to the village only after using a honeytoken or sending an exploit payload."

## 2. Session (`/sessions/[id]`)

- teljes idővonal
- a felismerési jelek magyarázattal
- a falu adatai (Daytona id, indulás, eltelt idő; hátralévő idő nincs)
- a generált artifactok listája
- Langfuse trace link

## 3. Ledger (`/ledger`)

- a `ThreatLedger` riportjai: támadó cím, bizonyíték hash, címke, idő, Snowtrace link
- a reporterek listája (két cég: "Potemkin (demo)", "Partner company (demo)")

## 4. Status (`/status`)

A 01 szerint, ebben a design-ban.

## Kész, ha

- [ ] `npm run check` zöld, a komponensek stub API-kkal is betöltő vagy üres állapotot mutatnak. Ez a merge gate.
- [ ] A merge után a mainen: a DEMO.md jelenetei a konzolon végigkövethetők, valódi adatokkal.
- [ ] 1440x900 screenshotok minden oldalról a DONE fájlban.
- [ ] A design szabályok tartva, az `apple-design` átnézés megvolt.
- [ ] `npm run check` zöld.

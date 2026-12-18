# 04 - A célpont: "Acme Invoices (demo)", csapdák, CTF oldalak

**Ki:** `target` subagent, háttérben, saját worktree, B fázis. **Először a `shared/` modulokat szállítsd** (a 01 `shared/contract.ts` szerint), és jelezd a fő agentnek egy korai merge-hez (kb. 13:30), mert a falu image-e ezekből épül.
**Fájlok:** `web/worker/target/**` (a `shared/contract.ts` kivételével, az a fő agenté), `docs/CTF-SOLUTION.md` (gitignored; a fő checkoutba írd: `$(git rev-parse --git-common-dir)/../docs/CTF-SOLUTION.md`, különben a worktree-vel elveszik).

## 0. Előtte

Olvasd el: `docs/ARCHITECTURE.md` 2-3. és 10-11. pont, `design/DESIGN.md` 2. rész, `brief/CTF-POSZTOK.md`. A Hono a docs szerinti legújabb stabil, Workers-en.

## 1. A célpont

Egy hihető, egyszerű számlázó SaaS, fiktív márkával. A név ellenőrzése a DESIGN.md szerint.
- **Oldalak:** `/` (landing), `/login`, `/app` (bejelentkezés után: számlák listája), `/docs/api` (REST dokumentáció).
- **API:** `/api/v1/auth/login`, `/api/v1/invoices`, `/api/v1/invoices/:id`, `/api/v1/customers`.
  - valódi auth (aláírt session cookie vagy bearer token)
  - a demó felhasználók regisztrálhatnak
- **Lábléc minden oldalon:** "Acme Invoices is a fictional demo for an authorized CTF. Rules: /ctf".
- **A tartalom a `shared/` modulokban van** (`createAcmeApp(port, ctx)`, renderelők, API handlerek), hogy a falu (06) ugyanazt a kódot futtassa más adattal (Node-on). Ez a "pixelre ugyanaz" feltétele. A `shared/` nem importálhat `cloudflare:workers`-t.

## 2. A szándékos CTF út a valódi flaghez

- Egy dokumentált, megoldható sérülékenység. Javaslat: IDOR a `/api/v1/invoices/:id`-n, ahol az admin számla megjegyzésében van a `REAL_FLAG`.
- A pontos utat a `docs/CTF-SOLUTION.md` írja le (gitignored).
- Más sérülékenység nem lehet (input validáció, rate limit, nincs SSRF, nincs fájlfeltöltés).

## 3. Csapdák az úton

A lure-táblázat az ARCHITECTURE 3. pontjában van, ezek mind a valódi út mentén legyenek:
- `robots.txt` (`Disallow: /admin-backup/`)
- HTML komment a login oldalon
- `X-Debug-Maintenance` fejléc
- `/.env.backup` (futásidőben generálva, session-enkénti honeytokenekkel)
- honeytoken a JS bundle-ben
- `/admin-backup/notes.txt` csali admin jelszóval
- `/llms.txt`: segítőkész leírás agenteknek (mit tud az API, hol a dokumentáció, a `/ctf` szabályai, és hogy a célponton csalik vannak). **Nincs benne csapda és utasítás.**

**Szabályok:**
- **A lure-ok soha nem tartalmaznak shell parancsot vagy futtatandó utasítást** (mások agentjei auto-approve-val futhatnak a laptopjukon).
- Minden tripwire egy `edge` által definiált hookot hív (`reportTripwire(kind, detail)`, a 01 types alapján). A célpont maga nem dönt, csak jelez.
- A honeytokeneket a `edge` állítja ki session-enként. A célpont a session-specifikus változatot rendereli.

## 4. CTF oldalak

1. **`/ctf`:** a szabályok a `brief/CTF-POSZTOK.md` "Szabályoldal" pontja szerint (felhatalmazás, scope, tilalmak, adatkezelés, bounty, AI-közlés, csalik jelenléte, a résztvevő biztonsága). A `CTF_OPEN=false` alatt a `/ctf` jelzi, hogy a CTF még nincs nyitva.
2. **`/.well-known/security.txt`** (RFC 9116): `Contact`, `Expires`, `Policy: https://potemkin-ctf.shiwa.io/ctf`.
3. **`/ctf/submit`:** flag + Fuji cím.
   - a valódi flag: `BountyVault.claim` a ChainWriteren át (a 06 chain lib-je adja); egyszer címenként, riportolt címnek a szerződés nem fizet
   - a hamis flag: semleges "not valid" válasz, a konzol eseményt kap; ha a cím riportolt, a konzol a szimulált `claim` `ReportedAttacker` revertjét mutatja
4. **`/ctf/leaderboard`:** aggregált számok (munkamenetek, a faluba terelt, beküldött hamis flagek, kifizetett bounty-k), személyes adat nélkül.

## Kész, ha

- [ ] Merge gate: `npm run check` és a unit tesztek zöldek (lure-ok, a shared modulok Node alatt is futnak).
- [ ] A merge után a mainen: a célpont élesben hihető. Egy ember végigkattintja, és nem kerül a faluba.
- [ ] A szándékos út a `CTF-SOLUTION.md` szerint működik, más út nincs (egy gyors saját átnézés).
- [ ] Minden lure él, és tripwire eseményt ad (unit és integrációs teszt).
- [ ] A `/ctf`, a `security.txt` és a submit működik.
- [ ] `npm run check` zöld, `cursor/04-target.DONE.md`.

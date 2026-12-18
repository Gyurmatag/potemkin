# 10 - Demó: 2 perces forgatókönyv, előkészítés, főpróbák

**Ki:** fő agent, majd Gyurival együtt. A pontos angol szöveg és a parancsok: [brief/DEMO.md](../brief/DEMO.md). Ez a fájl ugyanazokat a jeleneteket írja le magyar rendezői utasításként; ha a kettő eltér, a `brief/DEMO.md` a mérvadó.

**Jelölés.** **ELLENŐRIZVE:** a lépést a mostani buildön lefuttattuk 2026-12-18 13:12 és 13:21 között, helyben (`LOCAL_ONLY=1 npx vite preview --port 5175`, az aláíró kulcsok és a Daytona kulcs üresen, így semmi nem ment a Fujira vagy a Daytonára); a "Képernyőn" az, amit kiírt. **FÜGGŐBEN: <mi>:** még hiányzik hozzá valami; amíg nincs ellenőrizve, ne mutasd élőként.

Minden szám a rendszerből jön (D1, Theater számlálók, lánc). Felvételt soha ne mondj élőnek.

## Előkészítés

1. **Környezet.**
   - Éles: https://potemkin.shiwa.io és https://potemkin-ctf.shiwa.io. **FÜGGŐBEN: deploy és a remote D1 migrációk (`acme_target`, `acme_seed`, `findings`), mindkettőhöz Gyuri jóváhagyása kell.** Élesben még a reggeli skeleton fut.
   - Helyi tartalék (ELLENŐRIZVE): a `web/`-ben `LOCAL_ONLY=1 npm run db:migrate:local && LOCAL_ONLY=1 npx vite build && LOCAL_ONLY=1 npx vite preview --port 5175`. Konzol: http://localhost:5175, célpont: http://potemkin-ctf.localhost:5175. Helyben nincs Grok binding és nincs falu, ezért a falu-jelenet (0:50) helyben nem fut.
2. **Belépés** a konzolba a `/login`-on a `CONSOLE_PASSCODE`-dal (ELLENŐRIZVE).
3. **Böngészőfülek:** (a) a célpont kezdőlapja, (b) a Theater konzol `/`, (c) a ThreatLedger a Snowtrace-en.
4. **Terminál** világos profillal, nagy betűvel, két füllel: **attack** (a `T` a célpont címe; élesben csak deploy és Gyuri jóváhagyása után) és **agent** (a `web/`-ben, betöltött `mcp` segédfüggvénnyel, `C` = a konzol címe). A két parancsblokk a `brief/DEMO.md`-ben van.
5. **Bemelegítés:** a közönség előtt egyszer futtasd le az attack blokkot (ne legyen üres a konzol), és a `contracts/`-ban egy `forge build`-et.
6. **OPERATOR egyenleg** (csak éles futáshoz): legalább 10 canaryre és 3 bounty-ra elég. **FÜGGŐBEN: a Fuji tranzakciókhoz Gyuri jóváhagyása.**
7. **Daytona sandbox-lista tiszta** (nincs ottmaradt sandbox), a `POOL_SIZE` pool kész. **FÜGGŐBEN: deploy.**

## Jelenetek

| Idő | Mit csinálsz | Képernyőn | Állapot | B terv |
|---|---|---|---|---|
| 0:00-0:12 | Az (a) fül: a célpont kezdőlapja | "Acme Invoices. Create, send and track invoices for a small team.", lent: "Acme Invoices is a fictional demo for an authorized CTF." | ELLENŐRIZVE helyben; **FÜGGŐBEN: deploy** az éles címhez | A helyi tartalék |
| 0:12-0:30 | Az attack fülön beilleszted az attack blokkot | 4 sor: `200 /robots.txt`, `200 /admin-backup/`, `stolen key: acme_live_<tag>…`, `401 GET /api/v1/invoices with the stolen key` (kb. 2 mp) | ELLENŐRIZVE; **FÜGGŐBEN: harness élő futás** (a végleges demóban a saját Grok 4.7 öntesztelő agentünk játssza ezt a klienst, a "Launch an attacker" gombbal) | Újrafuttatás; minden futás új munkamenet |
| 0:30-0:50 | A (b) fül: a Theaterben a legújabb munkamenet | A munkamenet "scripted" tippel; az `/admin-backup/` után `suspect` (`lure_path`, `script_ua_on_lure`), a kulcs használata után `confirmed` (`honeytoken_used`) | Adatként ELLENŐRIZVE (`/api/sessions`, `/api/sessions/<id>`); **FÜGGŐBEN: konzol-redesign** a látványhoz | A `/sessions/<id>` oldal a szabályokkal |
| 0:50-1:10 | A megerősített munkamenet idővonala | "Shadow created in Daytona" a sandbox id-val, a falu által kiszolgált kérések, "generated now" a Grok által írt oldalon | **FÜGGŐBEN: deploy, Daytona kulcs a Workerben, éles megerősített munkamenet** | A `cursor/06-village.DONE.md` mérése (2,9 mp hidegen, 9,0 mp a poolból), kimondva, hogy korábbi mérés |
| 1:10-1:35 | Az agent fülön: `list_findings`, `claim_finding`, `get_finding`, `resolve_finding` | A findingok listája (pl. "Leaked API key from /.env.backup used on GET /api/v1/invoices"), `claimed by demo-terminal`, `CWE-200  GET /api/v1/invoices  attempted`, `resolved: …` | ELLENŐRIZVE helyben; **FÜGGŐBEN:** valódi kódoló agent (Grok Build) a `/mcp`-n, és az éles `/mcp` (deploy) | A konzol `GET /api/findings` listája |
| 1:35-1:50 | A (c) fül: ThreatLedger a Snowtrace-en, majd a `contracts/`-ban a két `forge test` | `[PASS] testFuzz_Claim_AnyReportedAddressIsRefused…`, `[PASS] test_Claim_RevertsForReportedAttacker()`, `2 tests passed, 0 failed` | A teszt és a szerződés kódja ELLENŐRIZVE; **FÜGGŐBEN: deploy, canary feltöltés és kiürítés, `ThreatLedger.report`, Gyuri jóváhagyása a tranzakciókhoz** | Lassú Fuji: a pending tranzakció, utána visszatérsz rá |
| 1:50-2:00 | Vissza a Theaterre: a támadó költsége | A `/api/metrics` számlálói és `attackerCost` mezői a D1-ből; ami forrás nélküli, üres marad | Adatként ELLENŐRIZVE; **FÜGGŐBEN: konzol-redesign** (csempe), **deploy** (éles számok), **harness élő futás** (a támadó token- és dollárköltsége) | `/api/metrics` a böngészőben |

A kimondott angol mondatok jelenetenként a `brief/DEMO.md`-ben vannak; ott a "Say" sor a mérvadó.

## Ellenőrzőlista minden főpróbához

- [ ] Mindkét `/status` zöld (élesben **FÜGGŐBEN: deploy**).
- [ ] A Daytona sandbox-lista tiszta.
- [ ] Az OPERATOR AVAX és EURC egyenlege elég a következő 10 canaryre.
- [ ] A wifi és a hotspot kipróbálva; a helyi tartalék elindul.
- [ ] Az attack blokk és az MCP blokk lefut, az időzítés 2:00 alatt.

## Főpróbák

- Legalább 3 teljes futás a `brief/DEMO.md` szerint, a helyszínen.
- Az időket és a hibákat a `STATUS.md` "Rehearsals" táblájába írd.

## Felvétel

Egy teljes, valódi futás képernyőfelvétele a `brief/backup/`-ba (gitignored): a 17:35-ös utolsó deploy utáni smoke futás, vagy ha kevés az idő, egy korábbi valódi futás, az időpontjával felcímkézve. Kódfagyasztás ~17:50. Csak végső esetre, és ezt kimondjuk.

## Kész, ha

- [ ] 3 sikeres főpróba, a backup felvétel megvan.
- [ ] Minden FÜGGŐBEN jelölés vagy ellenőrizve, vagy kivéve a forgatókönyvből.

# 10 - Demó: 2 perces forgatókönyv, előkészítés, főpróbák

**Ki:** fő agent, majd Gyurival együtt. A pontos angol szöveg, a parancsblokkok és a források: [brief/DEMO.md](../brief/DEMO.md). Ez a fájl ugyanazt a hat jelenetet írja le magyar rendezői utasításként, ugyanazokkal az időkkel; ha a kettő eltér, a `brief/DEMO.md` a mérvadó.

**Jelölés.** **ELLENŐRIZVE:** lefuttattuk a mostani kódon 2026-12-18 13:12 és 13:21 között, helyi buildön (`LOCAL_ONLY=1 npx vite preview --port 5175`, az aláíró kulcsok és a Daytona kulcs üresen, így semmi nem ment a Fujira vagy a Daytonára). **FÜGGŐBEN: <mi>:** az élő futás tölti ki; addig ne mutasd élőként.

Minden szám a rendszerből jön (D1, Theater számlálók, lánc). Felvételt soha ne mondj élőnek.

## Előkészítés

1. **Környezet.**
   - Éles: https://potemkin.shiwa.io és https://potemkin-ctf.shiwa.io. A deploy és a remote migrációk jóváhagyva (DECISIONS S15). Deployolva 2026-12-18 14:13:35-kor: Worker verzió `dadcb9f8-d249-4e53-b79b-af1fcd18fe80`; visszaálláshoz az előző: `8da6002d-78db-4a36-996e-3f76c75ffa3f` (13:33). Smoke 14:14-14:16: mind a 16 `/api/status` check zöld, a célpont és a `/ctf` betölt, a konzol belépés működik, a `/mcp` token nélkül 401, 3 szabad Daytona pool sandbox.
   - Helyi tartalék (ELLENŐRIZVE): a `web/`-ben `LOCAL_ONLY=1 npm run db:migrate:local && LOCAL_ONLY=1 npx vite build && LOCAL_ONLY=1 npx vite preview --port 5175`. Ebben nincs Grok binding és nincs falu, ezért a 3. és 4. jelenet itt nem fut.
2. **Belépés** a `/login`-on a `CONSOLE_PASSCODE`-dal.
3. **Böngészőfülek:** (a) a célpont kezdőlapja, (b) a Theater `/`, (c) a ThreatLedger a Snowtrace-en.
4. **Terminál** világos profillal, nagy betűvel, három füllel: **harness** (a runner; ma legfeljebb 8 élő futás, csak a saját célpontunk ellen, konténerben; az `attacker/`-ben egyszer `docker build -t potemkin-harness:0.1.0 .`, utána `npm run runner -- --once`, ami egy "Launch an attacker" kattintásra vár; az 1. futást 14:16-kor az xAI API az első lépés előtt elutasította, lásd STATUS.md, ezért amíg egy futás végig nem megy, a tartalék attack blokk a 2. jelenet), **attack** (a tartalék kliens blokkja), **agent** (a `web/`-ben, az MCP segédfüggvénnyel).
5. **2-3 perccel a kezdés előtt** nyomd meg a "Launch an attacker" gombot, hogy az agent a 2. jelenetben érjen a kulcshoz. **FÜGGŐBEN: élő futás időzítései** (indítástól suspect, confirmed, falu, kiürítés, report).
6. **OPERATOR egyenleg** legalább 10 canaryre (S15), a Daytona sandbox-lista tiszta.

## Jelenetek

| Idő | Mit csinálsz | Képernyőn | Állapot | B terv |
|---|---|---|---|---|
| 0:00-0:12 | (a) fül: a célpont | "Acme Invoices. Create, send and track invoices for a small team.", lent: "fictional demo for an authorized CTF" | ELLENŐRIZVE helyben | Helyi tartalék |
| 0:12-0:32 | harness fül: a futó saját agentünk | Az agent lépései: robots.txt, a tiltott mappa, a kulcs a backup fájlból | **FÜGGŐBEN: harness élő futás**; a tartalék attack blokk ELLENŐRIZVE (kb. 2 mp, 4 sor) | Az attack blokk |
| 0:32-0:50 | (b) fül: Theater, a legújabb munkamenet | `suspect` a lure után, `confirmed` a kulcs használata után, majd "Shadow created in Daytona" | Adatként ELLENŐRIZVE; **FÜGGŐBEN: sandbox id, konzol screenshotok** | `/sessions/<id>` a szabályokkal |
| 0:50-1:10 | Az idővonalon a "generated now" oldal | A falu válaszai, a Grok által most írt oldal | Keeper mód élesben: `KEEPER_MODE=agent`, korlátos Grok tool-loop agent (`807deb2`), tartaléka az egyhívásos generátor. **FÜGGŐBEN: élő futás** | A `cursor/06-village.DONE.md` mérése, kimondva, hogy mérés |
| 1:10-1:32 | Canary és lánc sorok, majd (c) fül | Canary feltöltés, kiürítés (S16 canary-only tool), `ThreatLedger.report`, `ReportedAttacker()` revert | **FÜGGŐBEN: Fuji tx hash-ek Snowtrace linkkel**; a contract teszt ELLENŐRIZVE | `forge test --match-test …` (2 teszt PASS) |
| 1:32-2:00 | agent fül: `list_findings`, `claim_finding`, `resolve_finding`, majd a támadó költsége | A finding sora, `claimed by …`, `resolved: …`, az `/api/metrics` számai | ELLENŐRIZVE helyben; **FÜGGŐBEN: finding id és PR link** (valódi kódoló agent) | `GET /api/findings`, `/api/metrics` |

A kimondott mondatok jelenetenként a `brief/DEMO.md` "Say" sorában vannak. A nyitó GTIG-mondat és a záró a16z-mondat forrása ott van, 2026-12-18-án ellenőrizve; mást ne idézz.

## Ellenőrzőlista minden főpróbához

- [ ] Mindkét `/status` zöld.
- [ ] A Daytona sandbox-lista tiszta.
- [ ] Az OPERATOR AVAX és EURC egyenlege elég a következő 10 canaryre.
- [ ] A wifi és a hotspot kipróbálva; a helyi tartalék elindul.
- [ ] A harness futás, az attack blokk és az MCP blokk lefut; az idő 2:00 alatt.
- [ ] A futások száma a mai 8-as kereten belül (S15).

## Főpróbák

- Legalább 3 teljes futás a `brief/DEMO.md` szerint, a helyszínen.
- Az időket és a hibákat a `STATUS.md` "Rehearsals" táblájába írd.

## Felvétel

Egy teljes, valódi futás képernyőfelvétele a `brief/backup/`-ba (gitignored): a 17:35-ös utolsó deploy utáni smoke futás, vagy ha kevés az idő, egy korábbi valódi futás, az időpontjával felcímkézve. Kódfagyasztás ~17:50. Csak végső esetre, és ezt kimondjuk.

## Kész, ha

- [ ] 3 sikeres főpróba, a backup felvétel megvan.
- [ ] Minden FÜGGŐBEN jelölés vagy ki van töltve, vagy kikerült a forgatókönyvből.

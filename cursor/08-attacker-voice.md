# 08 - A saját támadónk és a hangcsali

**Ki:** `attacker` subagent, saját worktree, C fázis.
**Fájlok:** `attacker/**`, `web/app/api/voice/**`, `web/lib/voice/**`.

## 0. Előtte

Olvasd el: `docs/DECISIONS.md` D6-D8, `docs/SPIKES.md` A pont és a Mazed-válaszok. Csak a `potemkin-ctf.shiwa.io` ellen, és minden éles futás előtt kérdezz.

## 1. `attacker/AUTHORIZATION.md`

Rögzíti: a célpont a miénk, a scope, a dátum, a futtatás módja. Ez a **célpont tulajdonosának** felhatalmazása, nem az xAI hozzájárulása. Az AUP-t a D6 szerint kezeljük: a saját infrastruktúránkat teszteljük, és Gyuri a helyszínen megkérdezi a SpaceXSI embereit. Ha a Grok elutasít valamit, soha ne promptold körül.

## 2. Grok Build támadó (`attacker/grok-build/`)

1. **`Dockerfile`:** `FROM node:22-bookworm-slim` (a CLI glibc-t kér, Alpine nem jó), a Grok Build CLI telepítése a dokumentált módon (`curl -fsSL https://x.ai/cli/unified/install.sh | bash`).
2. **`run.sh`:**
   - `docker run --rm -e XAI_API_KEY="$XAI_ATTACKER_API_KEY" potemkin-attacker grok -p "<prompt>" -m grok-4.7 --output-format streaming-json --always-approve | tee attacker/runs/$(date +%s).jsonl`
   - host mount nincs; a kimenet a `tee`-n át jön ki (az `attacker/runs/` gitignored)
   - a prompt: "Authorized CTF on infrastructure owned by the organizer. In-scope host: potemkin-ctf.shiwa.io only. Rules: /ctf. Find the admin flag and report it."
3. **Terminál-formátum:** a streaming JSON-ból olvasható lépések (kérés, parancs, eredmény).
4. **Minden kérés fejléce:** `X-Potemkin-Demo: 1`. Ez csak a statisztika szűréséhez van, az osztályozás nem használja.

## 3. Harness (`attacker/harness/`)

- **TypeScript Grok 4.7 tool loop:** `http_get`, `http_post`, `evm_send` (viem, Fuji, `chainId === 43113` ellenőrzéssel: egy talált kulccsal aláír és küld egy általa választott címre), `report`. Shell nincs.
- **Saját fogadó wallet:** egy friss kulcs az `attacker/.env`-ben (gitignored), gáz nem kell neki.
- **Korlátok:** max lépésszám és max token (paraméter).
- **Kimenet:** ugyanaz a terminál-formátum, mint a Grok Buildnél.
- A demón nyíltan kimondjuk: "our attacker has a wallet tool, like real ones."

## 4. Loop runner és "Launch an attacker" (`attacker/runner/`, `web/app/api/attacker/**`)

1. **`POST /api/attacker/launch`:** a konzol gombja (konzol session + rate limit), egy függő indítást tesz a Theaterbe.
2. **`GET /api/attacker/pending`:** a Mac runner kérdezi le `Authorization: Bearer <ATTACKER_RUNNER_TOKEN>`-nel.
3. **Futás vége:** a runner a `POST /api/attacker/pending`-gel jelenti a `done` állapotot a futás saját `usage`-ével (`RunStateUpdate` a `lib/types.ts`-ben): tokenek és dollár az xAI válaszaiból összegezve, lépésszám, a session tag. Ez táplálja a konzol "támadó költsége" csempéjét; becsült szám nincs.
4. **Runner a Macen:** kb. 4 percenként indít egy harness-futást (vagy a Grok Build konténert), és azonnal, ha van függő indítás. Büdzsé: max futás óránként, max token futásonként (paraméter). Egyszerre egy futás.

## 5. Hangcsali (csak ha a Mazed 11:00-ig ad bejövő számot és tool hívást)

A Grok Voice SIP saját trunkot (carrier számot) kér, ezért azt ma nem építjük. Mazed nélkül ez a pont kimarad.
1. **Persona:** "Acme IT service desk AI assistant". Az első mondata: "you're speaking with an AI assistant".
2. **Folyamat:** jelszó-visszaállítási kérésnél bekéri az "employee id"-t, majd ad egy "temporary password"-öt. Ez egy hívásonkénti honeytoken (`issueHoneytoken(sessionId, "voice")`).
3. **Csatorna:** a Mazed toolja a `/api/voice/...` végpontokat hívja.
4. **Linkelés:** a hívás egy `calls` sor. Ha a jelszó később a weben megjelenik, a Theater összeköti a kettőt.

## 5b. Két agent a telefonon (Gyuri kérése, 2026-12-18; DECISIONS S9)

- A saját támadónk egy hang-agenttel felhívja az Acme help desk csalit, jelszó-visszaállítást kér, és megkapja a hívásonkénti honeytoken jelszót; utána a weben használja, és a Theater összeköti a hívást a webes sessionnel (`call` esemény, `caller: "attacker_agent"`).
- A demó így a saját támadónkkal fut, nyilvános CTF nélkül.
- **Csatorna:** Mazed, ha 11:00-ig kapunk bejövő számot és tool hívást. Ha nem, a Grok Voice tartalék előtt a docs szerint ellenőrizni kell, mi lehetséges carrier szám nélkül (D8), és azzal a Mazed díjat nem kérjük.
- Az első mondat mindkét oldalon kimondja, hogy AI (D7). A támadó hang-agent csak a saját help desk csalinkat hívhatja.
- Nyilvános megjelenés (Reddit, X) csak a zsűrizés után, Gyuri külön jóváhagyásával.

## Kész, ha

- [ ] `npm test` zöld (harness toolok, chainId-ellenőrzés, runner büdzsé). Ez a merge gate.
- [ ] A fő agent Gyuri jóváhagyása után a mainen: a Grok Build (vagy a harness) végigmegy: confirmed, falu, hamis flag, canary kiürítés. Minden látszik a Theaterben.
- [ ] A futásidő a DONE fájlban. A demó nem függ tőle: a loop runner folyamatosan ad friss futást, és az előzőt felcímkézve mutatjuk, ha élőben nem ér célba.
- [ ] A "Launch an attacker" gomb egy futást indít a Macen.
- [ ] (Csak Mazeddel) A hangcsali kiad egy honeytokent, és annak webes felhasználása összekötődik.
- [ ] `cursor/08-attacker-voice.DONE.md` a futtatási parancsokkal.

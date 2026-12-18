# Mi kell tőled (Potemkin)

Éjjel előkészítve 2026-12-18 00:10-01:30 között. A közös fiókok ugyanazok, mint a Pfandnál.

## Ami éjjel már elkészült

- [x] **Daytona** fiók (Google, shiwaforce). Itt központi, ebben futnak a támadónkénti álcégek.
- [x] **Olostep** és **Apify** fiók (itt nem központi).
- [x] **Avalanche Builder Hub** fiók, a faucet 24 óra cooldownban.
- [x] **Testnet walletek** (Fuji), kulcsok a gitignored `fuji-wallets.dev.vars`-ban, címek a `docs/WALLETS.md`-ben:
  - **OPERATOR:** 0,15 AVAX és 15 EURC, ebből fizetjük a bounty-t
  - **CANARY:** 0,03 AVAX és 5 EURC. Ez a csali wallet: a kulcsa szándékosan bekerül az álcégbe, és ha valaki kiüríti, a tranzakció lebuktatja.
- [x] **Langfuse** szervezet elérhető, **xAI console** be van lépve (5,00 dollár kredit, Tier 0).
- [x] **REPORTER_2** wallet (a második riportoló "cég"), 0,01 AVAX gázzal; a kulcs a `fuji-wallets.dev.vars`-ban.
- [ ] **Git:** a távoli eszközök nem írhatnak `.git` mappába, ezért a repót neked kell létrehoznod (1 perc, lent az A részben). A `.gitignore` már kész, a titkok ignored lesznek.
- [x] **Generált titkok** a `~/Desktop/potemkin/.dev.vars`-ban (session só, honeytoken titok, valódi flag, konzol jelszó, runner token). Ne generáld újra őket. A konzol jelszava a `CONSOLE_PASSCODE` értéke.
- [ ] **Mazed:** a regisztráció szünetel, a hozzáférést a helyszínen kell kérni.

## A) Reggel (kb. 45 perc)

A kulcsok a `~/Desktop/potemkin/.dev.vars` fájlba (gitignored, már létezik, csak az üres sorokat töltsd ki). Chatbe és promptba soha.

0. **Git repó (először ezt):**
   ```
   cd ~/Desktop/potemkin && git init -b main && git symbolic-ref HEAD refs/heads/main && git add -A && (git ls-files | grep -qxE '\.dev\.vars|fuji-wallets\.dev\.vars' && echo "STOP: titok a stage-en" || git commit -m "plan")
   ```
   Ha a `STOP` sort látod, ne menj tovább, és nézd meg a `.gitignore`-t. (Egy üres `.git` vázmappa már ott van az éjszakai előkészítésből, a `git init` ezt rendben kitölti.)

1. **xAI:**
   - API kulcs `potemkin-hackathon` néven.
   - **Kredit-feltöltés:** javaslat 25-50 dollár. A dinamikus csalitartalom és a saját támadó agentünk is Groköt hív.
   - **A támadó agentnek külön kulcs kell** (`XAI_ATTACKER_API_KEY`). Az xAI kulcsokon csak qps/tpm limit és modell-hozzáférés állítható, költségkorlát nem. Ha szigorú plafon kell, egy külön xAI team saját előre fizetett kredittel, automatikus feltöltés nélkül; ha nem, a runner büdzséje (futás/óra, token/futás) a korlát.
2. **Daytona:**
   - app.daytona.io > Keys > Create, majd `DAYTONA_API_KEY=...`.
   - Ellenőrizd az e-mail-megerősítést, mert az a Tier 1 feltétele.
3. **Langfuse:** új projekt `potemkin`, majd a kulcsok és a projekt ID.
4. **Cloudflare a Macen:** `npx cf auth login`, majd `npx cf auth whoami` (cfi-ops).
5. **GitHub:** `gh auth status`.
6. **Grok Build CLI a Macen:**
   - `grok --version` (ha nincs: `curl -fsSL https://x.ai/cli/unified/install.sh | bash`)
   - a támadó demóhoz a headless mód kell
7. **Eszközök a Macen** (otthon, ne a helyszíni wifin):
   - Docker: `colima start && docker run --rm hello-world`
   - Daytona CLI: `brew install daytonaio/cli/daytona-v0`
   - Foundry: `foundryup && forge --version`
   - Node 22.12 vagy újabb
8. **A shiwa.io zóna bot-beállításai (Cloudflare dashboard):** nézd meg, be van-e kapcsolva a Bot Fight Mode vagy az AI crawler/agent tiltás. Ha igen, az agentek el sem érik a `potemkin-ctf.shiwa.io`-t. Te döntsd el, hogyan engedsz rá (a zóna más szolgáltatásait ne érintsd), és írd a `docs/SPIKES.md` "Other notes" sorába.
9. **Posztolás:** a CTF-et csak az esemény chatjében hirdetjük, X és Reddit a zsűrizés előtt nem (`brief/CTF-POSZTOK.md`).

## B) 10:00-12:00 a helyszínen

1. **Szervezők:**
   - Lehet-e template-et használni?
   - Nyerhet-e egy projekt több díjat?
   - **Szabad-e egy CTF-et hirdetni a résztvevőknek** (a saját, szándékosan csalis appunk ellen, szabályokkal)? Kifejezett igen kell.
   - Színpadi demó lesz, vagy asztalonként zsűriznek?
   - Van-e közös chat (Discord, WhatsApp), ahová kiteheted?
   - Bejelentenék-e?
2. **SpaceXSI emberei:** rendben van-e az AUP szerint, hogy a saját Grok Build agentünk a saját CTF célpontunkat támadja, és hogy a Grok csali-tartalmat ír egy meghirdetett, fiktív CTF-hez? (A D6 szerint az AUP a "hacking"-et kivétel nélkül tiltja, ezért kérdezd meg.)
3. **Mazed csapat (határidő 11:00):**
   - Kaphat-e a Live Agent egy bejövő telefonszámot (help desk csali)?
   - Tud-e tool callt indítani a mi API-nk felé?
   - Ha 11:00-ig nincs igen, a hangcsali kimarad.
4. **Daytona:**
   - Van-e hackathon kredit vagy magasabb tier?
   - A sandbox hálózata `networkBlockAll`-lal teljesen zárható-e?
   - Mennyi a preview URL késleltetése?
5. **Team1:**
   - Rendben van-e a Fuji?
   - Érdekes-e nekik a közös támadó-nyilvántartás, amit szerződések is kikényszerítenek (a bounty vault)?

## C) 12:00-tól

1. **Indítás:** Grok Build Agents Window, a `~/Desktop/potemkin` mappa, majd a `cursor/00-INDITO-PROMPT.md` beillesztése.
2. **Amit jóvá kell hagynod:**
   - GitHub repó (`Gyurmatag/potemkin`, privát)
   - deploy (`potemkin.shiwa.io` és `potemkin-ctf.shiwa.io`)
   - secretek
   - Fuji deploy
   - **a CTF nyilvánossá tétele:** a `cursor/09-ctf-launch.md` biztonsági listája után, és csak a te döntéseddel
3. **Döntések:**
   - a CTF meghirdetése (hol és mikor)
   - Pfand vagy Potemkin (12:00-kor, a szervezők és a SpaceXSI válaszai alapján; az ajánlás a Pfand)
   - a hangcsali (csak Mazeddel)
   - a saját támadónk: Grok Build headless vagy a saját harness

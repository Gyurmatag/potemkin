# Potemkin (magyar összefoglaló)

Védekező csali-réteg webappokhoz. Gyuri solo projektje a Grok Build Hackathon Vienna-n (2026-12-18, WU Wien). Az angol, zsűrinek szóló README a gyökérben van: [README.md](../README.md); ez a fájl ugyanazt mondja magyarul, röviden.

## Mit csinál

A Potemkin a webapp elé áll, és minden kérést **determinisztikus kóddal** pontoz. A böngésző és a jól viselkedő AI agent a valódi appot kapja, érintetlenül: az `llms.txt` olvasása, a markdown kérése vagy egy agent user-agent soha nem számít ellene. Egy kliens csak akkor **megerősített** támadó, ha felhasznál egy elhelyezett honeytokent (egy csaliból ellopott hozzáférést), vagy exploit payloadot küld. Onnantól a kérései a saját, elszigetelt **Daytona sandboxába** (a "faluba") mennek: ott az app csalimásolata fut, hamis adatokkal, munkamenetenkénti honeytokenekkel és egy testnet **canary wallettel**. Amit a csali nem ismer, azt a **Grok 4.7** írja meg menet közben (a "falu gondnoka"). Ha a canaryt kiürítik, a támadó címe a **ThreatLedger** szerződésbe kerül az Avalanche Fujin, amit más cégek és szerződések is olvashatnak. Minden lépés élőben megjelenik a **Theater** konzolon, és minden megerősített támadásból **finding** lesz, amit a csapat kódoló agentje **MCP**-n át átvehet és lezárhat.

Csak védekezés: nincs visszatámadás, más rendszerét nem vizsgáljuk, a támadó saját kulcsait nem gyűjtjük. A célpont, az "Acme Invoices (demo)", kitalált, és engedélyezett CTF-et futtat.

## A pontozási szempontok és a bizonyítékok

A részletes, ellenőrizhető lista (fájlok, parancsok, számok) az angol README "Judging criteria at a glance" részében van. Röviden:

- **Agent capability (30%):** a findingok MCP-n át (helyben ellenőrizve: két megerősített munkamenet két findingot nyitott magától, egy MCP-kliens listázta, átvette, elolvasta és lezárta az egyiket); a Grok falu-gondnok strukturált kimenettel és determinisztikus szűrővel; a determinisztikus osztályozó 110 teszttel. **FÜGGŐBEN (2. fázis):** a védekező öntesztelő harness végleges eszközei és az élő futás eredménye.
- **Usefulness & impact (25%):** a "támadó költsége" a D1-ből (`/api/metrics`), becslés nélkül; alacsony téves riasztási kockázat; a támadásból feladat lesz; a `BountyVault` szerződés nem fizet a listán szereplő címnek.
- **Use of Grok Build (15%):** lásd lent, `git log`-gal ellenőrizhető.
- **Creativity (15%):** támadónként saját Daytona falu, Grok által írt ismeretlen oldalak, HMAC-honeytokenek, canary wallet mint riasztó, hang-honeypot (csak váz).
- **Demo & pitch (15%):** [brief/DEMO.md](../brief/DEMO.md) (angol), rendezői jegyzet: [cursor/10-demo.md](../cursor/10-demo.md). **FÜGGŐBEN (2. fázis):** a deployt, az élő harnesst és az új konzolt igénylő lépések.

## Mi él és mi nem (2026-12-18, 13:10 CET)

- **A mai build nincs deployolva.** Élesben még a reggeli skeleton fut (Worker verzió `3eb97fba`): a https://potemkin.shiwa.io a skeleton kezdőlapját adja ("A decoy village for AI attackers", "Live room"), a https://potemkin-ctf.shiwa.io a "Coming soon" oldalt, a `/ctf` a szabályok vázlatát. Mind 200-zal válaszolt.
- **D1:** élesben csak a `potemkin_init` migráció fut; az `acme_target`, `acme_seed` és `findings` csak helyi.
- **CTF:** a szervezők és a SpaceXSI jóváhagyták a nyílt CTF-et ([docs/SPIKES.md](SPIKES.md)), de nincs megnyitva (`CTF_OPEN=false`).
- **Az öntesztelő harness** élesben még nem futott.
- **Lánc:** mindkét szerződés kint van a Fujin (`eth_getCode` 13:10:50-kor: ThreatLedger 5128 bájt, BountyVault 4735 bájt; 13:23:27-kor mindkét riportoló regisztrálva a nevével, a vaultban 3 EURC). Potemkin `report` vagy canary-feltöltő tranzakció még nem ment ki; a Snowtrace forrás-verifikáció nincs kész.
- **Falu-gondnok és Daytona a Workerből:** deployolt Workerből még nem futott; a Daytona-mérések egy Node-os futásból valók, ugyanazzal a kóddal.
- **Hang:** a `voice/` a Percept-1 help desk csali váza; a hívó oldal és a LiveKit szoba nincs kész. A D7 szerint a csalinak az első mondatában meg kell mondania, hogy AI; a mostani instrukciók ezt még nem mondják.
- **Nincs megépítve:** az x402 tarpit (stretch).

## Szerződések (Avalanche Fuji, 43113)

- ThreatLedger: [`0x9bDD9d5B5878A140ecA6BC6717E0C3a1f961718E`](https://testnet.snowtrace.io/address/0x9bDD9d5B5878A140ecA6BC6717E0C3a1f961718E)
- BountyVault: [`0x80e5aad2D78827DA24c99a6529bDC03e30ab2141`](https://testnet.snowtrace.io/address/0x80e5aad2D78827DA24c99a6529bDC03e30ab2141)
- EURC: `0x5E44db7996c682E92a960b65AC713a54AD815c6B`. Walletek és riportolók: [docs/WALLETS.md](WALLETS.md).

## Hogyan készült Grok Builddel

Minden commit Gyuri git-identitásával készül. Amit a Grok Build csinált, annak a commitján ott a `Co-Authored-By: Grok Build <grok@x.ai>` trailer; minden más commit Gyurié. Listázás: `git log --grep='Co-Authored-By: Grok Build' --format='%h %s'`. A `main` ágon (`b0f92d6`) a 19 commitból 3 ilyen: `f111cb9` (öntesztelő harness, runner, Grok Build konténer, tesztek, CI job), `c3316a3` ("Launch an attacker" sor, runner-használat a metrikákban, dokumentáció), `b0f92d6` (a CTF-jóváhagyás a `docs/SPIKES.md`-ben). A `wt/docs` ág dokumentációs commitjai is ezzel a trailerrel mennek. A többi 16 commit Gyurié. A termékben a Grok 4.7 a falu gondnoka, és az öntesztelő harness is Grok 4.7 agent.

## Hol mi van

| Fájl | Mire való |
|---|---|
| [README.md](../README.md) | Angol README a zsűrinek, bizonyítékokkal |
| [brief/PITCH.md](../brief/PITCH.md) | Probléma, megoldás, szponzorok, létező megoldások, források |
| [brief/DEMO.md](../brief/DEMO.md) | A 2 perces demó és pitch forgatókönyve (angol) |
| [docs/ARCHITECTURE.md](ARCHITECTURE.md) | Komponensek, osztályozás, falu, lánc, API (angol) |
| [docs/DECISIONS.md](DECISIONS.md) | Döntések docs linkkel és olvasási dátummal |
| [STATUS.md](../STATUS.md) | Aktuális állapot és nyitott jóváhagyások |
| [AGENTS.md](../AGENTS.md) | Szabályok a kódoló agenteknek |
| [cursor/](../cursor/) | Feladatfájlok (magyar) és DONE riportok |

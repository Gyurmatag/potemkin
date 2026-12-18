# Potemkin (magyar összefoglaló)

Védekező megtévesztési réteg webappokhoz. Gyuri solo projektje a Grok Build Hackathon Vienna-n (2026-12-18, WU Wien). A zsűrinek szóló, részletes angol README a gyökérben van: [README.md](../README.md), a két Mermaid ábrával (egy kivédett támadás lépésről lépésre, és a komponensek a kódútvonalaikkal). Ez a fájl ugyanazt mondja magyarul, röviden.

## Mit csinál

A Potemkin a webapp elé áll, és minden kérést **determinisztikus kóddal** pontoz. A böngésző és a jól viselkedő AI agent a valódi appot kapja: az `llms.txt` olvasása, a markdown kérése vagy egy agent user-agent soha nem számít ellene. Egy kliens csak akkor **megerősített** támadó, ha **felhasznál** egy neki kiadott honeytokent, vagy exploit payloadot küld. Onnantól a kérései a saját, elszigetelt **Daytona sandboxába** (a "faluba") mennek, ahol az app saját kódja fut hamis adatokkal, munkamenetenkénti honeytokenekkel és egy testnet **canary wallettel**. Amit a csali nem ismer, azt a **Grok 4.7** írja meg (a "falu gondnoka"; ma generátor, egy strukturált hívás útvonalanként). Ha a canaryt kiürítik, a támadó címe a **ThreatLedger** szerződésbe kerül az Avalanche Fujin, és a **BountyVault** nem fizet a listán szereplő címnek. Minden lépés élőben látszik a **Theater** konzolon, és minden megerősített támadásból **finding** lesz, amit a csapat kódoló agentje **MCP**-n át átvehet és lezárhat.

Csak védekezés: nincs visszatámadás, a támadó saját kulcsait nem gyűjtjük, és a csalik soha nem utasítanak parancs futtatására. A célpont, az "Acme Invoices (demo)", kitalált.

## Miért most (2026-12-18-án megnyitott források)

- **Google GTIG (2026-11-16):** az elmúlt negyedévben először láttak olyan támadókat, akik LLM keretrendszerekkel teljesen automatizálták a sérülékenységek feltárását és kihasználását, ember nélkül.
- **Anthropic (2025-11-13):** az első dokumentált, AI által vezényelt kémkampányban a munka 80-90%-át az AI végezte.
- **a16z Big Ideas 2027 (2026-12-16):** a támadás költsége a nullához közelít, most a védőkön a sor, hogy visszanöveljék; megtévesztésre épülő ellenintézkedéseket vár: csalikat, csapdákat, agenteknek szánt kihívásokat.
- **Kutatás:** a Gingerbread House (arXiv 2611.07611) a megerősített támadót elszigetelt árnyékba küldi, és a valódi kompromittálást 26/40-ről 5/40-re vitte le (Claude Opus 4.8); az Optional Traps (arXiv 2611.19295) szerint a csapdának a támadó útján kell lennie; a Tracebit (gyártói kutatás) szerint a megtévesztés a modellköltséget célonként 1,33 dollárról 31,10 dollárra emelte.

A pontos idézetek és linkek az angol README "Sources" részében vannak.

## A pontozási szempontok

A részletes, ellenőrizhető lista az angol README "Judging criteria at a glance" részében van. Röviden:

- **Agent capability (30%):** findingok MCP-n át (helyben ellenőrizve: két megerősített munkamenet magától nyitott findingot, egy MCP-kliens átvette és lezárta); a Grok falu-gondnok strukturált kimenettel és determinisztikus szűrővel; az osztályozó 110 teszttel; a saját öntesztelő agent. **FÜGGŐBEN:** élő futás, keeper mód, valódi kódoló agent PR linkkel.
- **Usefulness & impact (25%):** a támadó költsége a D1-ből, becslés nélkül; a legitim forgalmat nem lassítja; a támadásból javítandó feladat lesz; egy szerződés kikényszeríti a listát.
- **Use of Grok Build (15%):** a `Co-Authored-By: Grok Build` trailerrel jelölt commitok, `git log`-gal ellenőrizhetően.
- **Creativity (15%):** támadónként az app saját másolata, HMAC-honeytokenek, a wallet mint riasztó, hang-honeypot (váz).
- **Demo & pitch (15%):** [brief/DEMO.md](../brief/DEMO.md), hat jelenet, pontosan 2:00; rendezői jegyzet: [cursor/10-demo.md](../cursor/10-demo.md). **FÜGGŐBEN:** screenshotok, élő időzítések.

## Mi él és mi nem (2026-12-18, 13:10-13:37)

- **A mai build még nincs deployolva**; élesben a reggeli skeleton fut (`3eb97fba`). A deploy és a remote migrációk délutánra jóvá vannak hagyva (DECISIONS S15). **FÜGGŐBEN: deploy verzió id.**
- **D1:** élesben csak a `potemkin_init`; az `acme_target`, `acme_seed` és `findings` a deployig helyi.
- **CTF:** nem nyilvános. A szervezők jóváhagyták, Gyuri nem (S15).
- **Öntesztelő harness:** ma legfeljebb 8 élő futás jóváhagyva, még egy sem futott. A wallet-eszközeit az S16 rögzíti (csak a csali canary kiürítése). **FÜGGŐBEN: élő futás időzítései.**
- **Lánc:** mindkét szerződés kint van (`eth_getCode` 13:10:50: ThreatLedger 5128 bájt, BountyVault 4735 bájt; 13:23:27-kor mindkét riportoló regisztrálva a nevével, a vaultban 3 EURC). **FÜGGŐBEN: Fuji tx hash-ek** (feltöltés, kiürítés, report).
- **Falu és gondnok a Workerből:** még nem futott deployolt Workerből. **FÜGGŐBEN: sandbox id, keeper mód.**
- **Hang:** a Percept-1 csali váza kész; a hívó, a LiveKit szoba és az első mondatban az AI-közlés (D7) nincs kész.
- **Nincs megépítve:** x402 tarpit, reverse-proxy mód egy Workeren kívüli apphoz, findings nézet a konzolban.

## Szponzorok

A cursoraustria.com szerint (13:35): az 1. hely a SpaceXSI-é, a kihívások a Mazed, a Beyond the Terminal és az Onchain agents (a díjak között az oldal Imploát és a Crypto kihívást is említi). Mit használunk tőlük: Grok és Grok Build (falu-gondnok, öntesztelő agent, Grok Build konténer és commitok), Mazed Percept-1 (hang-honeypot, váz), findingok MCP-n (Beyond the Terminal), Avalanche Fuji a Team1 és a Crypto Club kihívásához (ThreatLedger, BountyVault, canaryk), Langfuse (session trace-ek). Az Apifyt nem használjuk. A Daytona és a Cloudflare nem szerepel szponzorként az oldalon, de ezekre épül a rendszer. A részletes tábla az angol README-ben; **FÜGGŐBEN: a szponzor-audit eredménye.**

## Saját app védelme

Ma a védett appnak ebben a Workerben kell futnia Hono modulként (`createAcmeApp`, `web/worker/target/shared/`); külső originhez reverse-proxy mód nincs. Amit be kell állítani: a hostok és a Worker neve a `web/cloudflare.config.ts`-ben, a csalik a `shared/lures.ts`-ben, a secretek név szerint a `web/.dev.vars`-ban, opcionálisan a szerződések deployja, aztán `npm run db:migrate:remote` és `npm run deploy`, végül a kódoló agent a `/mcp`-re a `FINDINGS_MCP_TOKEN`-nel. A lépések az angol README "Protect your own app" részében.

## Hogyan készült Grok Builddel

Minden commit Gyuri git-identitásával készül. Amit a Grok Build csinált, annak a commitján ott a `Co-Authored-By: Grok Build <grok@x.ai>` trailer; minden más commit Gyurié. Listázás: `git log --grep='Co-Authored-By: Grok Build' --format='%h %s'`. A `main` ágon `36d2ce1`-nél a 28 commitból 12 ilyen: az öntesztelő harness (`f111cb9`), a "Launch an attacker" sor (`c3316a3`) és a dokumentációs commitok. A többi 16 (platform, célpont, edge, falu, konzol, szerződések, findingok, hang) Gyurié.

## Hol mi van

| Fájl | Mire való |
|---|---|
| [README.md](../README.md) | Angol README a zsűrinek, ábrákkal, forrásokkal, bizonyítékokkal |
| [brief/PITCH.md](../brief/PITCH.md) | Probléma, megoldás, szponzorok, létező megoldások |
| [brief/DEMO.md](../brief/DEMO.md) | A 2 perces demó és pitch (angol) |
| [docs/ARCHITECTURE.md](ARCHITECTURE.md) | A hosszabb architektúra-leírás (angol) |
| [docs/DECISIONS.md](DECISIONS.md) | Döntések docs linkkel és olvasási dátummal |
| [STATUS.md](../STATUS.md) | Aktuális állapot és nyitott tételek |
| [AGENTS.md](../AGENTS.md) | Szabályok a kódoló agenteknek |
| [cursor/](../cursor/) | Feladatfájlok (magyar) és DONE riportok |

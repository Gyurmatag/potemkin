# Potemkin: pitch

Csak élő demót zsűriznek. Ez a sztori és a válaszok alapja. Az angol mondatok a színpadra valók.

## a16z keret (Gyuri kérése, 2026-12-18)

A Potemkin közvetlen válasz az a16z egyik 2027-es tézisére, ezért a pitch e köré épül.

- **A forrás, ellenőrizve 2026-12-18-án:** a16z "Big Ideas 2027, Part 2" (2026-12-16), "Making agentic hacking more costly", Matt Gleason (security engineer, a16z Frontier). Szerinte a támadás költsége a nullához közelít, és 2027-ben a védők megtévesztésre épülő aktív ellenintézkedéseket vetnek be: "decoys, traps and challenges designed for agents". A kulcsmondat: "It's now on defenders to drive that cost back up." A labor-kísérletük szerint egy akadály előtt álló hacker agent szinte mindig megtette, amit nem kellett volna. https://a16z.com/newsletter/big-ideas-2027-part-2/
- **Őszintén:** a cikk nem nevez meg céget vagy terméket. Azt mondjuk, hogy "a16z described this category", nem azt, hogy ők minket ajánlanak. A cikk egy a16z Frontier labor-írásra hivatkozik (https://a16zfrontier.com/posts/article/deceiving-ai-hacking-agents/), ezt még nem olvastuk: idézés előtt el kell olvasni.
- **Egy szám, ami a tézist méri:** a "támadó költsége" a konzol tetején (`MetricsResponse.attackerCost`): idő a faluban, csalik által kiszolgált kérések, valódi kérések a megerősítés után (cél: 0), a saját támadónk elégetett tokenjei és dollárjai, szemben a védekezés költségével. Minden szám a rendszerből jön (AGENTS.md 5.), és a Tracebit-adat (1,33 dollárról 31,10 dollárra) mellé tesszük.
- **Ami befektetői szemmel a vállalkozást adja:**
  - **Belépési pont:** drop-in Cloudflare réteg egy publikus app elé; a csalik a cég saját kódjából generálódnak, ezt egy CDN nem tudja (nem látja a kódot).
  - **Hálózati hatás és adat-árok:** a `ThreatLedger` cégek között megosztott; minden új ügyfél minden ügyfelet véd, és a falvakban rögzített agent-viselkedés tanítóadat a felismeréshez.
  - **Bővítés csatornákra:** a hangcsali-páros (két agent beszél) a telefonos csatornát mutatja; a Mandiant szerint a vishing a második leggyakoribb kezdeti behatolási mód (11%).
- **A színpadi nyitó mondat:** "Two days ago a16z wrote that it's now on defenders to drive the cost of agentic hacking back up. This is what that looks like, running."

## A probléma (20 másodperc)

> "Attackers now run autonomous agents that probe your app around the clock. Last month Google's threat team reported attackers fully automating vulnerability discovery and exploitation, with no human in the loop, for the first time. Defenders still answer with alerts that a human reads the next morning."

**Egy mondatban:** "Potemkin gives AI hackers a fake copy of your app: they think they've won, they burn their money, and every key they steal tells you who they are."

**Üzleti eset két mondatban:** "AI agents now hack websites around the clock with no human involved, and Google saw the first fully automated attacks this quarter. Potemkin plugs into Cloudflare in front of a company's app, sends those agents into a fake copy built from its own code, and is sold per protected app per month, like bot protection."

- **GTIG (Google Threat Intelligence, 2026-11-16):** a negyedévben először figyeltek meg teljesen automatizált sérülékenységfeltárást és kihasználást, ember nélkül. https://cloud.google.com/blog/topics/threat-intelligence/agentic-threat-activity-crosses-a-significant-threshold
- **Anthropic (attack navigator):** 832 feltérképezett, kitiltott fiók között a "közepes vagy magasabb kockázatú" arány 33,5%-ról 56,1%-ra nőtt 2025 márciusa és 2026 márciusa között. Az Anthropic szerint ebben a jobb felismerés is szerepet játszhatott. https://www.anthropic.com/research/attack-navigator
- **Mandiant M-Trends 2026:** a vishing a második leggyakoribb kezdeti behatolási mód (11%). https://cloud.google.com/blog/topics/threat-intelligence/m-trends-2026
- **a16z Big Ideas 2027, Part 2 (2026-12-16):** Matt Gleason "Making agentic hacking more costly" része szerint a védőknek megtévesztésre épülő aktív ellenintézkedések kellenek: csalik, csapdák és agenteknek szánt kihívások. Ezt a színpadon idézd. https://a16z.com/newsletter/big-ideas-2027-part-2/
- **Tracebit kutatás:** a csalik ("Context Bombs") a teljes kompromittálást 99%-ról 19%-ra vitték le, és egy sikeres támadás modellköltségét 1,33 dollárról 31,10 dollárra emelték. https://agentic.tracebit.com/

## A megoldás (30 másodperc)

> "Potemkin builds a fake village for AI attackers. Agents are welcome on your app; the moment one uses a key it stole or sends an exploit, Potemkin quietly moves it into its own sandbox: a copy of your app generated from your own code, with fake data that Grok keeps writing as the agent explores. The agent thinks it is winning. The crypto wallet it finds in a leaked .env is a canary on Avalanche: the moment it tries to drain it, its address is flagged in a shared registry that any company, or any contract, can check."

A név tiszteletadás a 2005-ös SOSP "Potemkin Virtual Honeyfarm" kutatásnak; a biztonsági zsűritagoknak ez hitelességet ad. https://research.google/pubs/scalability-fidelity-and-containment-in-the-potemkin-virtual-honeyfarm/

Rétegek:
1. **Felismerés a peremen (Cloudflare Worker):**
   - gyanú: lure-útvonalak (robots.txt Disallow, HTML komment, debug fejléc, `.env.backup`), 404-sorozatok
   - megerősítés csak lopás vagy támadás esetén: egy ellopott honeytoken felhasználása, vagy exploit payload (SQLi, path traversal, SSRF)
   - a jól viselkedő agentek szívesen látottak: az `llms.txt` olvasása, a markdown kérése vagy egy agent user-agent soha nem csapda
   - állapotok: normal, suspect, confirmed (a Gingerbread House megerősítés-alapú modellje nyomán)
2. **Támadónkénti álcég (Daytona):**
   - a megerősített támadó saját, hálózatilag zárt sandboxot kap, ugyanazon a hostneven át proxyzva
   - az álcég a cél app saját kódjából készül (ugyanaz a Hono modul fut élesben és a faluban)
   - az ismeretlen útvonalakra a "village keeper" (Grok 4.7) generál konzisztens tartalmat, amit támadónként tárolunk (az AgentSnare elve). Ez a védekező oldal agentje; az osztályozás közben determinisztikus kód marad.
3. **Canary-k és lánc (Avalanche Fuji):**
   - csali kulcsok és jelszavak
   - egy valódi, kis egyenlegű csali wallet, aminek a kulcsa az álcég `.env`-jében van
   - a kiürítési kísérlet tranzakciója felfedi a támadó címét, amit a `ThreatLedger` szerződés rögzít, két riportoló céggel
   - a `BountyVault` a listát olvassa: megjelölt cím nem vehet fel bountyt (a revert élőben látszik), vagyis szerződések is használják a listát, nem csak dashboardok
4. **Hangcsali (csak Mazeddel, opcionális):**
   - egy AI help desk, ami a hívás elején közli, hogy AI (EU AI Act 50. cikk)
   - egy jelszó-visszaállítást kérő hívónak csali jelszót ad
   - ha ez a jelszó később a weben megjelenik, a telefonhívás és a webes támadás egy személyhez kötődik
5. **Élő CTF a teremnek:** csak a szervezők jóváhagyásával, csak az esemény chatjében meghirdetve. Reddit és X a zsűrizés előtt nem.

## Miért most

- Az agentek olcsón támadnak, a védekezés nem skálázódik emberrel.
- A kutatás friss és erős:
  - **Gingerbread House** (arXiv 2611.07611, 2026 november): a csalikat egy LLM tervezi meg a forráskódból, a megerősített támadó egy elszigetelt árnyékba kerül. Az Opus támadó valódi sikerei 26/40-ről 5/40-re estek.
  - **Gingerbread House, ARTEX:** a Google által is jelzett ARTEX eszköz 20/40-ről 0/40-re esett.
  - **AgentSnare:** 60 próbából 0 valódi kihasználás, védelem nélkül 29 (pass@3, 4 támadó modell).

  Termékek is vannak már (lent), de mind a hálózaton belül tesznek ki csalit, vagy generikus oldalakat adnak a crawlereknek.
- A Daytona-féle sandboxok 1 másodperc alatt indulnak, így támadónként saját világ fér bele.

## Üzleti modell

- **Vevők:** SaaS cégek, fintechek, bankok, MSSP-k, akiket automatizált agentek szkennelnek.
- **Termék:** drop-in Cloudflare réteg (Worker és Daytona). A csalik a saját repójukból generálódnak, a riasztások a SIEM-be mennek.
- **Árazás (javaslat, nyilvános benchmark nincs):**
  - kb. 1000 € védett alkalmazásonként havonta, plusz sandbox-percek
  - ingyenes csomag agent-canary-kkel
  - prémium: a megosztott `ThreatLedger` támadó-hírszerzés
- **Vevők és csatorna:** AppSec csapatok Cloudflare-en futó fintech, kripto és SaaS cégeknél; MSSP-k mint értékesítési csatorna.
- **Miért nem a Cloudflare csinálja?** "Cloudflare sees traffic, not your code. Decoys built from your source and a separate sandbox per attacker need repo access. We run on Cloudflare, so they're a partner or acquirer."
- **Mérhető érték:**
  - mennyi időt töltött a támadó a faluban
  - hány valódi végpontot nem ért el
  - mennyi canary sült el

  A riport a valódi rendszerből jön.

## Challenge-ek (cursoraustria.com, 2026-12-18)

- **1. díj (EUR 1 500), mindenki versenyez érte:** "The best AI agent overall". A teljes Potemkin.
- **Mindhárom challenge-et visszük** (Gyuri döntése: valószínűleg több is választható):
  - **Onchain agents (EUR 500):** canary walletek, `ThreatLedger` két riportolóval, `BountyVault`, ami megjelölt címnek nem fizet. Élesben fut a Fujin (DECISIONS S14).
  - **Mazed (EUR 1 000 + kredit), "see and talk":** a Percept-1 az Acme help desk csali egy LiveKit szobában; a hívó a támadónk Grok hang-agentje vagy egy zsűritag kamerával. LiveKit fiók és a Percept-1 Python plugin kell (S10).
  - **Beyond the Terminal (EUR 1 000), "shared workspace for a team and its AI coding agents":** minden megerősített támadásból egy finding lesz (mit próbált az agent, melyik kérés működött a faluban, a teljes nyom). A csapat a konzolban látja, a csapat kódoló agentje (Grok Build, Cursor) egy MCP szerveren veszi fel és javítja, és a konzol mutatja, ki dolgozik rajta. Építés a mag után.
- **Beküldés:** 18:00-ig, nyilvános GitHub repó, kb. tíz kérdés, ebből 3-4 a Grok Build használatáról. Zsűrizés 18:00-tól, győztesek és demók 20:00-kor.

## Szponzorok és szerepük

| Szponzor | Mit csinál a Potemkinben | Mennyire lényegi |
|---|---|---|
| SpaceXSI / Grok | A Grok a védekező agent: a "village keeper" élőben írja az álcéget ("generated now" jelvények). A Grok Build párhuzamos worktree-branchekben építette a délutáni részt: `d368d47`-nél a 47 commitból 31 viseli a trailerét (öntesztelő támadó, keeper agent, SOC konzol, dokumentáció); ellenőrzés: `git log --grep='Co-Authored-By: Grok Build'`. "We red-teamed ourselves with a Grok 4.7 agent that Grok Build wrote", soha nem "Grok steals crypto". | Központi |
| Daytona | Támadónként egy hálózatilag zárt sandbox, ebben fut az álcég. | Központi |
| Avalanche / Team1 | Csali wallet, `ThreatLedger` két riportolóval, `BountyVault`, ami a listát olvassa és megjelölt címnek nem fizet. Stretch: x402 tarpit USDC-vel. | Központi |
| Mazed | Percept-1 hangcsali: az Acme help desk egy LiveKit szobában, a hívó a támadónk Grok hang-agentje vagy egy zsűritag kamerával ("see and talk"). LiveKit fiók és Python worker kell (DECISIONS S10); csak ha 15:00-ig fut. | Opcionális |
| Langfuse | Támadói munkamenetek trace-ként, a csali-generálás spanjai. | Közepes |
| Olostep, Apify, Imploa | Nem célozzuk. | Nincs |

## Mennyire eredeti, őszintén

- **Már létezik:** a kutatás (AgentTrap, Gingerbread House, AgentSnare, Cloak-Honey-Trap), a klasszikus csalitechnológia (Thinkst Canary, SentinelOne Hologram, CounterCraft), és 2026-ban AI-agentek elleni termékek is: Tracebit, Zscaler Deception, Acalvio Deception Guardrails, Beelzebub, Galah.
- **Pozícionálás:** "Tracebit, Zscaler and Acalvio put decoys inside your network. Cloudflare's Labyrinth feeds generic pages to scrapers. Potemkin sits at the front door of a public app and gives each attacking agent its own working copy of that app."
- **Ami új:** termékként egy folyamatba kötve:
  - a támadónkénti, kódból generált álcég Daytonában
  - a láncon élő canary
  - a cégek közötti `ThreatLedger`
  - a `BountyVault`, ami a listát szerződésben kényszeríti ki
  - az élő CTF a teremnek, ami a demót valódi adattal tölti fel (a szervezők jóváhagyásával)

## Létező hasonló megoldások

- **AgentTrap** (arXiv 2610.02869): sentinel végpontok és állapottartó megtévesztés autonóm pentest agentek ellen. https://arxiv.org/pdf/2610.02869
- **Gingerbread House** (arXiv 2611.07611): forráskódból tervezett csalik, az elszigetelt árnyék, tarpit. https://arxiv.org/pdf/2611.07611
- **AgentSnare** (arXiv 2607.26998): a támadás útvonala mentén generált, konzisztens csalikörnyezet. https://arxiv.org/pdf/2607.26998
- **Cloak, Honey, Trap / CHeaT** (USENIX Security 2025): LLM-specifikus honeytokenek és csapdák. https://github.com/Daniel-Ayz/CHeaT
- **Palisade LLM Agent Honeypot:** AI támadók megfigyelése élesben, prompt injection kérdéssel. https://www.lesswrong.com/posts/mmXx7KWviAtT3FixP/hunting-for-ai-hackers-llm-agent-honeypot
- **agent-honeypot** (GitHub): szintetikus MCP szerverek, canary dokumentumok, ujjlenyomat. https://github.com/alizafarbati/agent-honeypot
- **Cloudflare AI Labyrinth:** generált útvesztő AI crawlereknek. https://blog.cloudflare.com/ai-labyrinth/
- **Amazon MadPot:** nagy léptékű csali-infrastruktúra. https://www.aboutamazon.com/news/aws/amazon-madpot-stops-cybersecurity-crime
- **Thinkst Canarytokens:** csali AWS kulcsok és dokumentumok. https://docs.canarytokens.org/guide/aws-keys-token
- **Apate.ai:** AI áldozat-personák, amelyek csalóktól gyűjtenek hírszerzési adatot. https://techcrunch.com/2026/10/14/apate-sends-ai-agents-undercover-to-get-scammed-so-they-can-gather-fraud-intelligence/
- **O2 Daisy:** AI "nagymama", aki a telefonos csalók idejét pazarolja. https://www.npr.org/2024/12/10/nx-s1-5220362/daisy-ai-granny-o2-fraud-spam-prevention
- **Cloudflare Pay per crawl, AWS WAF AI traffic monetization (2026 június):** HTTP 402 alapú díj botoknak. https://blog.cloudflare.com/introducing-pay-per-crawl/ · https://aws.amazon.com/about-aws/whats-new/2026/06/aws-waf-ai-traffic-monetization
- **Tracebit ("AI Attack Detection", 20 millió dolláros A kör 2026 március):** csalik AI támadók ellen a hálózaton belül. https://agentic.tracebit.com/
- **Zscaler Deception:** csali LLM chatbotok és MCP szerverek; Amex GBT esettanulmány (2026 augusztus). https://www.zscaler.com/de/blogs/customer-stories/how-deception-helps-amex-global-business-travel-trap-autonomous-ai-attacks
- **Acalvio Deception Guardrails** (2026-07-31): eltérített belső agentek ellen. https://securitybrief.co.uk/story/acalvio-launches-ai-deception-guardrails-for-agents
- **Beelzebub** (3 millió eurós seed, 2026 július): LLM-generált csalik. https://www.unite.ai/beelzebub-raises-e3m-to-scale-ai-powered-deception-across-enterprise-networks/
- **Galah:** nyílt forrású LLM web honeypot, ami ismeretlen útvonalakra választ generál. https://github.com/0x4d31/galah
- **CounterCraft:** megtévesztés AI agentek ellen (CSO cikk). https://www.csoonline.com/article/4250541/ai-agents-are-finding-deception-technology-hard-to-resist.html

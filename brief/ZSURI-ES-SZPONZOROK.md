# Zsűri és szponzorok: kinek mit mutass (Potemkin)

Díjak, amikre reálisan lő: 1. hely (1500 €) és crypto (500 €). A Mazed díj csak akkor, ha 11:00-ig kapunk bejövő számot és tool hívást. Az Imploát és az Olostepet nem célozzuk, de az Olostep CEO-nak az "agents welcome" keret szól (ő agenteknek ad webes hozzáférést). Ha asztalonként zsűriznek, a 60-90 mp-es változat a `brief/DEMO.md`-ben van.

| Ki | Mit akar látni | Mit mutass |
|---|---|---|
| SpaceXSI | A legjobb AI agent, a Grok a motor | A Grok a védekező agent: a "village keeper" élőben írja az álcéget ("generated now" jelvények). A Grok Build párhuzamos worktree-branchekben építette a délutáni részt: `d368d47`-nél a 47 commitból 31 viseli a trailerét (öntesztelő támadó, keeper agent, SOC konzol, dokumentáció); ellenőrzés: `git log --grep='Co-Authored-By: Grok Build'`. "We red-teamed ourselves with a Grok 4.7 agent that Grok Build wrote", soha nem "Grok steals crypto". |
| Daytona (szponzor) | Valódi, értelmes sandbox használat | Támadónként egy hálózatilag zárt sandbox, gyors indulás, automatikus törlés. A konzol mutatja a sandbox id-t és az életciklust. |
| Muhlis (Mazed) | Live agent igazi használatban | Csak ha megvan a Mazed hozzáférés: az AI help desk csali, ami a hívás elején AI-ként mutatkozik be. Grok Voice-os helyettesítővel nem kérjük a Mazed díjat. |
| Team1, Crypto Club (crypto díj) | Avalanche technológia érdemben (értékajánlat, technikai mélység, Avalanche használat) | Csali wallet, `ThreatLedger` két riportoló céggel, és a `BountyVault`, ami a listát olvassa: egy megjelölt cím `claim`-je élőben revertel. Ez mutatja, hogy szerződések használják a listát, nem csak dashboardok. Stretch: x402 tarpit USDC-vel. |
| Biztonsági zsűritagok (Effractor, Trenon, Ingenters) | Valós technika, nem színjáték | A felismerési jelek nyíltan, a Langfuse trace, a kutatási alap (Gingerbread House, AgentSnare, Tracebit), a név mint tiszteletadás a 2005-ös "Potemkin Virtual Honeyfarm" előtt, és hogy mi nem működik még. |
| Türker Ince (Al Jazeera) | Emberi történet | "The attacker spent its night in a village that does not exist." |

## Várható kérdések

**"Nem etikátlan csapdát állítani?"**
> "It's a defensive deception on our own system, with an explicit authorized CTF and rules. The voice decoy says it's an AI in its first sentence, as the EU AI Act requires. We never attack back; we only record and flag."

**"Mi van, ha egy legitim felhasználót terel az álcégbe?"**
> "Agents are welcome. Confirmation needs something a normal user or a well-behaved agent never does: using a key it stole, or sending an exploit. Reading llms.txt or asking for markdown is never a signal. Suspicion alone just slows things down."

**"A támadó agentek nem veszik észre?"**
> "Some do. Research shows agents often keep acting on traps even after they say they spotted them. And every minute it spends checking is a minute not spent on the real app."

**"Mi a blockchain szerepe?"**
> "Two things. A canary wallet that reveals the attacker's address the moment it tries to steal, and a shared append-only registry of those addresses that other contracts can enforce, like our bounty vault refusing to pay a flagged address. Today an admin key admits reporters; in production that's a multisig of the member companies."

**"Miért nem elég egy WAF?"**
> "A WAF blocks, and the agent moves on to the next target with what it learned. Potemkin keeps it busy, learns its playbook, and burns its budget."

**"A Palisade honeypotja 8,1 millió próbálkozásból csak 8 lehetséges AI agentet talált. Van ez a probléma?"**
> "That was 2024. This November Google's threat team reported attackers fully automating discovery and exploitation for the first time, and a16z called for agent-specific decoys two days ago. We'd rather have the trap ready before the traffic."

**"Miben más, mint a Tracebit, a Zscaler vagy a Cloudflare AI Labyrinth?"**
> "Tracebit, Zscaler and Acalvio put decoys inside your network. Cloudflare's Labyrinth feeds generic pages to scrapers. Potemkin sits at the front door of a public app and gives each attacking agent its own working copy of that app."

**"Miért nem csinálja ezt a Cloudflare?"**
> "Cloudflare sees traffic, not your code. Decoys built from your source and a separate sandbox per attacker need repo access. We run on Cloudflare, so they're a partner or acquirer."

**"Mennyibe kerül a csali tartalom generálása?"**
> "Per-session budget in the code, cached per attacker, and cost comes from the gateway logs. Most of the village is pre-generated from the code; Grok only fills the gaps."

## Kerüld

- Ne mondd, hogy "hack back" vagy "visszatámadunk". Nem csinálunk ilyet.
- Ne állítsd, hogy minden agentet megfog.
- Ne mondd, hogy ez a termékkategória nem létezik: létezik (Tracebit, Zscaler, Acalvio, Beelzebub, Galah); a különbség a pozícionálás.
- Felvételt soha ne mutass élőként; az előző futást az idejével címkézve.
- Valódi cég nevét ne használd a célpontban.

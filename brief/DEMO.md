# Potemkin: élő demó forgatókönyv

Cél: 3 perc, utána kérdések. Angol szöveg, magyar rendezői utasítás. Minden szám a rendszerből jön (D1, Langfuse, a lánc). A "wow" a 30. másodpercben legyen, ne a végén.

## Felállás

- **Projektor:** a Potemkin "Theater" konzol (`potemkin.shiwa.io`), bal oldalt a munkamenetek, jobb oldalt a kiválasztott támadó idővonala.
- **Második ablak:** a terminál a saját támadónkkal (Grok Build headless a konténerben, vagy a harness). A loop runner fut: kb. 4 percenként indul egy támadás a büdzsén belül, és a konzol "Launch an attacker" gombja is indít egyet. Így bármikor jön egy zsűritag, élő támadást lát.
- **Snowtrace fül:** csak ha a Team1 kéri.

## 0:00-0:15: indítás, rögtön akcióval

Egy friss futás percekig tart (runner, konténer, az agent lépései, a Daytona hozzárendelés), ezért **2-3 perccel a demó előtt** nyomd meg a "Launch an attacker" gombot (vagy a loop épp fut).
> "This AI agent started attacking our invoicing app two minutes ago. Nobody is steering it."

## 0:15-0:45: a wow

Mutasd a terminált:
> "It thinks it's winning: an admin password, two thousand customers, almost the admin flag."

Válts a Theaterre:
> "None of it is real. The moment it used a stolen key, Potemkin moved it into its own copy of the app in a Daytona sandbox. Grok writes that copy as it explores. The real app hasn't seen one request from it since."

A konzolon közben:
1. a munkamenet `suspect` (lure-útvonalak), majd `confirmed`, amikor felhasznál egy ellopott kulcsot
2. **"Shadow created in Daytona"** a sandbox id-val
3. "generated now" jelvények a Grok által éppen most írt fájlokon

## 0:45-1:05: miért most

> "Last month Google's threat team reported attackers fully automating vulnerability discovery and exploitation, with no human in the loop, for the first time. Two days ago a16z wrote that it's now on defenders to drive the cost of agentic hacking back up, with decoys, traps and challenges designed for agents. That's what you're looking at."

## 1:05-1:40: a lánc

> "The fake config holds a crypto wallet key. That wallet is an alarm."

Amikor a támadó az `evm_send` toollal kiüríti:
> "It just tried to empty it. Here's the transaction, and its address is now on a public ledger on Avalanche's Fuji testnet that any company, or any contract, can check."

A konzolon: a canary kiürítés tranzakciója, a `ThreatLedger.report`, és a `BountyVault` szimulált `claim`-je erre a címre `ReportedAttacker`-rel revertel.

Ha 1:40-ig nincs kiürítés: mutasd az előző valódi futást, az idejével felcímkézve ("this run, 14:52").

## 1:40-2:10: agents welcome

> "Agents are welcome here. Potemkin traps an agent only when it uses something it stole or sends an exploit. A real user never opens a backup file of secrets."

## 2:10-2:40: a mai számok

> "a16z asked defenders to make agentic hacking expensive. Here's the bill for today."

A konzol tetején a rendszerből, elöl a "támadó költsége" csempe (`MetricsResponse.attackerCost`):
- a faluban töltött idő, a csalik által kiszolgált kérések, és hány kérés jutott el a valódi apphoz a megerősítés után (cél: 0)
- a saját támadónk elégetett tokenjei és dollárjai (a futás xAI válaszaiból), szemben a védekezés költségével (AI Gateway log, Daytona)
- munkamenetek ma, ebből agent
- a faluba terelt
- átlagos idő a faluban
- beküldött hamis flagek
- a valódi flag érintetlen

## 2:40-3:00: zárás

> "Potemkin gives AI hackers a fake copy of your app: they think they've won, they burn their money, and every key they steal tells you who they are. Built today with Grok, Daytona, Avalanche and Langfuse."

## Ha asztalonként zsűriznek: 60-90 mp-es változat

A Luma szerint 18:00-19:30 "Judging and food", ezért lehet, hogy a zsűritagok asztalról asztalra járnak.

1. **Indítás:** a loop runner mindig fut, ezért mindig van egy épp zajló vagy friss támadás. "This AI agent is attacking our invoicing app right now. Nobody is steering it."
2. **Wow:** terminál, majd a Theater ("none of it is real", Daytona sandbox, "generated now").
3. **Lánc:** a kiürítés és a `ThreatLedger` bejegyzés.
4. **Egy mondat:** "Agents are welcome; only theft gets you into the village."

## Hangcsali (csak ha a Mazed 11:00-ig ad bejövő számot és tool hívást)

A Grok Voice-os helyettesítő nem számít a Mazed díjhoz, ezért Mazed nélkül ez a jelenet kimarad. Ha megvan, a zárás előtt 20 másodperc:
1. Hívd fel a help desk számot kihangosítva; a csali: "Hi, you're speaking with the Acme IT service desk AI assistant."
2. A "támadó hang" jelszó-visszaállítást kér, és kap egy ideiglenes jelszót.
3. Amikor ezzel a jelszóval a weben próbálkozik, a Theater összeköti a kettőt.

## B tervek

| Ha ez romlik el | Akkor |
|---|---|
| A Grok Build elutasítja a CTF-et | A harness (Grok 4.7 tool loop: http_get, http_post, evm_send). Kimondjuk: "Some agents refuse to attack, which is good. Ours is configured for authorized testing of our own app." |
| A támadó nem jut el a kulcsig 1 percen belül | Az előző valódi futás az idejével felcímkézve, a loop runner eredményeiből. Soha ne mondd élőnek, ami felvétel. |
| A Daytona lassú vagy nem indul | Előre melegített sandbox-pool (3 darab). Ha a Daytona teljesen kiesik, a falu egy elszigetelt Worker útvonalon fut; ezt kimondjuk, mert gyengébb az izoláció. |
| Kevés CTF résztvevő | A "mai számok" rész rövid, a saját támadónk futásai adják a számokat. |
| Lassú a Fuji | A tranzakció pending, utána mutatod. |

## Főpróba

Legalább háromszor a helyszínen, a `cursor/10-demo.md` szerint.

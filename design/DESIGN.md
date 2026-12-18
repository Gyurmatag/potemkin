# Potemkin design rendszer

Két felület, két réteg.

## 1. Potemkin konzol ("Theater", `potemkin.shiwa.io`)

- **Alap:** a Shiwaforce design skill és az `apple-design` skill. Referencia: `~/Desktop/mkik/gptrees-esg-asszisztens` és `~/Desktop/mkik/design/DESIGN.md`.
- **Brand (2026-12-18 15:30, Gyuri, S24):** világos, letisztult termék-UI. Az alap a nagy, kortárs AI-termékoldalak nyelve (meleg fehér papír, közel-fekete tinta, fekete pill gombok, nagy, vékony, szoros címsorok, nagy lekerekítés), de **nem másolat**: a Potemkin saját elemei a *homlokzat-gömb* (a csali dolgok gömbje mögött szaggatott kontúr, a "nem létező mélység", mint a logóban), a *serif kiemelés* (egy szó a címben `ui-serif` dőlttel), és a folytonos = valódi / szaggatott = homlokzat vonalnyelv. A korábbi sötét "Night shift" téma megszűnt.
- **Termékkeret:** a publikus `/` egy termékoldal (hero, Detect / Divert / Record tabok, "How it works", egysoros telepítés, valódi infrastruktúra, záró blokk). Belépve ugyanez a `/` a Theater. "Get started" → `/onboarding` (a tag-onboarding ág adja). Nincs demo/mock szöveg a konzolban: környezet-chip, óra, "Restricted" címke kikerült.
- **UI nyelv:** angol. Egy első látogató ~10 másodperc alatt érti: egy elsődleges gomb (self-test), köznyelvi címkék, fogalom-definíciók hover/focus-ra (`components/term.tsx`).

### Színek: minden szín egy jelentés

A világos tokenek `web/app/tokens.css`-ben (WCAG AA, a mért értékek a fájl fejlécében). Egy jelentés / szín:

| Token | Jelentés |
|---|---|
| `ok` | a valódi rendszer érintetlen / normál forgalom |
| `warn` | suspect |
| `bad` | confirmed támadó, canary elsült |
| `decoy` | a falu (shadow): ami a csaliban történik |
| `decoy-hot` | csak "generated now" |
| `chain` | láncra írt esemény |
| `brand` | navigáció, elsődleges gomb, fókusz (közel-fekete, nem színárnyalat) |

A gömbök (`.orb-real` zöldesszürke, `.orb-village` ibolya, `.orb-chain` narancs) az egyetlen dekoráció; önmagukban nem hordoznak jelentést, mindig felirat áll mellettük.

### Tipográfia, forma, mozgás, háznyelv

- **Betűk:** rendszer-sans (SF Pro Display a címekhez, 400-as súly, −0.03em), rendszer-serif dőlt egy kiemelt szóhoz, monospace (hash, cím, útvonal, számok); nincs webfont-letöltés.
- **Formák:** panel 16 px, nagy szekciók 24–28 px, gombok és chipek pill alakúak; a konzol levegősebb, de továbbra is sűrű adatfelület.
- **Háznyelv (solid / dashed):**
  - folytonos vonal = a valódi rendszer (`.real-line`)
  - szaggatott vonal = a homlokzat / csali (`.front`, `.front-soft`)
  - **stage set** = a falu anyaga: szaggatott él + finom, statikus átlós satír (`.stage`, `.stage-soft`); csak a falu használja (idővonal-sor, falu readout, falu chip, faluba került session panel)
- **Mozgás:** 150–220 ms, kritikusan csillapított. `prefers-reduced-motion` / `prefers-reduced-transparency` / `prefers-contrast: more` tiszteletben.

### Képernyők

1. **Theater (`/`):** live-ops fejléc (env, stream, óra); perimeter; attacker cost (minden `AttackerCost` mező, null = n/a + forrás); Real app / Village readout; self-test launch; session lista (szűrők + demo filter) containment pips-szel; kiválasztott session logja (időoszlop, solid/dashed rail).
2. **Session (`/sessions/[id]`):** investigation view: fact strip, containment track, timeline + evidence panelek (village stage set ha bent van).
3. **Findings (`/findings`):** közös queue (claim / resolve), evidence; finding lépések az idővonalon.
4. **Ledger (`/ledger`):** a `ThreatLedger` bejegyzései (támadó cím, bizonyíték hash, idő), Snowtrace linkkel.
5. **Status (`/status`):** valódi ellenőrzések: D1, DO, R2, Grok, Daytona, Fuji, Langfuse, Mazed vagy Grok Voice.
6. **Login (`/login`):** restricted panel, a védett cél és a lánc a láblécben.

## 2. A célpont ("Acme Invoices (demo)", `potemkin-ctf.shiwa.io`)

- Egy hihető, egyszerű számlázó SaaS (fiktív). Az agent számára valódinak kell tűnnie: landing, login, dashboard, REST API dokumentáció.
- **A fiktív név:** az "Acme" a közismert fiktív cégnév; a korábbi "Kassa" helyett ezt használjuk, mert a kassza több valódi termék neve is. Ne találj ki új nevet. Valódi márka, logó és bank sehol.
- **Saját, egyszerű arculat:** fehér háttér és egy zöldeskék hangsúly (`#0E7C86`), Inter. Nem kell szépnek lennie, hitelesnek kell lennie.
- **A lábléc minden oldalon:** "Acme Invoices is a fictional demo for an authorized CTF. Rules: /ctf".
- **A falu ugyanígy néz ki, pixelre.** Ez a lényeg.

## Tilos (mindkét felületen)

- bal oldali színes csík kártyákon
- scanline, glitch, "terminál-zöld a feketén" hacker-esztétika
- visszaszámláló vagy hátralévő idő
- szlogenszerű szöveg, kis kapitális címkék a címek fölött (eyebrow)
- valódi cégnév vagy logó

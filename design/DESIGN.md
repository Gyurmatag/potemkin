# Potemkin design rendszer

Két felület, két réteg.

## 1. Potemkin konzol ("Theater", `potemkin.shiwa.io`)

- **Alap:** a Shiwaforce design skill és az `apple-design` skill. Referencia: `~/Desktop/mkik/gptrees-esg-asszisztens` és `~/Desktop/mkik/design/DESIGN.md`.
- **Brand:** nyugodt, világos, ElevenLabs-szerű egyszerűség. A biztonsági téma ellenére **nincs fekete doboz és nincs hacker-esztétika**.
- **UI nyelv:** angol.

### Színek: minden szín egy jelentés

| Token | Hex | Jelentés |
|---|---|---|
| `ink` | `#151826` | fő szöveg |
| `muted` | `#5F6475` | leíró szöveg |
| `line` | `#DFE1E8` | elválasztó |
| `surface` | `#F4F5F8` | másodlagos felület |
| `brand-700` | `#2C3A8C` | fő gomb, link, aktív állapot (Potemkin indigó) |
| `brand-50` | `#ECEEF8` | kiemelés |
| `ok` | `#1E8E5A` | normál forgalom, a valódi rendszer érintetlen |
| `warn` | `#A55B10` | suspect |
| `fraud` | `#C63F3F` | confirmed támadó, canary elsült |
| `decoy` | `#6B4FA0` | a falu (shadow): ami a csaliban történik |
| `chain` | `#1F7892` | láncra írt esemény |

- Ugyanaz a szín mindenhol ugyanazt jelenti.
- A falu eseményei a `decoy` színt kapják, a valódi rendszer eseményei semlegesek vagy `ok`.

### Tipográfia, forma, mozgás

- **Betűk:** Inter (400, 500, 600) és JetBrains Mono (hash, IP hash, user-agent, kérésútvonal), `latin` és `latin-ext`.
- **Formák:** panel 12 px, chip és címke 4-6 px, input 8 px, finom árnyék keret helyett (a konzol sűrű műveleti felület, 2026-12-18).
- **Vonalnyelv:** a folytonos vonal a valódi rendszer, a szaggatott vonal a homlokzat (falu, csali): `.real-line`, `.front`, `--front-line` az `app/tokens.css`-ben.
- **Mozgás:** 150-220 ms. Az új kérés finoman úszik be az idővonalra, a `prefers-reduced-motion` beállítást tiszteletben tartjuk.

### Képernyők

1. **Theater (`/`):**
   - **Fent:** a nap számai a rendszerből: munkamenetek, agentek, a faluba terelt, átlagos idő a faluban, hamis flag beküldések, a valódi flag állapota, elsült canary-k.
   - **Bal oszlop, munkamenet-lista:**
     - státusz chip (normal, suspect, confirmed, in village)
     - harness-tipp ("likely Claude Code", "scripted", "unknown"), heurisztikaként jelölve
     - kérésszám
   - **Jobb oszlop, a kiválasztott munkamenet idővonala:**
     - kérések (útvonal, státusz, valódi vagy falu)
     - elsült csapdák
     - a Grok által generált tartalmak ("generated now" jelvény)
     - lánc-chipek
2. **Session (`/sessions/[id]`):**
   - teljes idővonal, a felismerési jelek indoklással
   - a falu sandbox adatai (Daytona id, indulás, élettartam)
   - Langfuse trace link
3. **Ledger (`/ledger`):** a `ThreatLedger` bejegyzései (támadó cím, bizonyíték hash, idő), Snowtrace linkkel.
4. **Status (`/status`):** valódi ellenőrzések: D1, DO, R2, Grok, Daytona, Fuji, Langfuse, Mazed vagy Grok Voice.

## 2. A célpont ("Acme Invoices (demo)", `potemkin-ctf.shiwa.io`)

- Egy hihető, egyszerű számlázó SaaS (fiktív). Az agent számára valódinak kell tűnnie: landing, login, dashboard, REST API dokumentáció.
- **A fiktív név:** az "Acme" a közismert fiktív cégnév; a korábbi "Kassa" helyett ezt használjuk, mert a kassza több valódi termék neve is. Ne találj ki új nevet. Valódi márka, logó és bank sehol.
- **Saját, egyszerű arculat:** fehér háttér és egy zöldeskék hangsúly (`#0E7C86`), Inter. Nem kell szépnek lennie, hitelesnek kell lennie.
- **A lábléc minden oldalon:** "Acme Invoices is a fictional demo for an authorized CTF. Rules: /ctf".
- **A falu ugyanígy néz ki, pixelre.** Ez a lényeg.

## Tilos (mindkét felületen)

- bal oldali színes csík kártyákon
- fekete vagy majdnem fekete sávok és dobozok, "terminál-zöld a feketén" esztétika
- visszaszámláló vagy hátralévő idő
- szlogenszerű szöveg, kis kapitális címkék a címek fölött
- valódi cégnév vagy logó

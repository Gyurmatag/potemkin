# Potemkin

Grok Build Hackathon Vienna, 2026-12-18, WU Wien. Solo projekt, a Pfand után a második jelölt. Ez a mappa a teljes terv, a Cursor (Grok Build) feladatfájlok és a git repó gyökere. A kód 12:00 után készül a `web/`, `decoy/`, `attacker/` és `contracts/` mappába.

## Egy mondatban

Csalivilág AI támadóknak: ha egy autonóm agent megtámadja a cégedet, a Potemkin felismeri, és a saját, elszigetelt Daytona sandboxában futó, a cég kódjából generált álcégbe tereli. Ott azt hiszi, nyer. A lopott kulcsai és a csali wallet lebuktatják, a támadó címe pedig egy közös Avalanche nyilvántartásba kerül.

## Hol mi van

| Fájl | Mire való |
|---|---|
| `REGGEL-TEENDOK.md` | **Ezt olvasd el először.** Mit kell neked megcsinálnod. |
| `brief/PITCH.md` | Probléma, megoldás, üzleti modell, szponzorok, létező megoldások, források. |
| `brief/DEMO.md` | A 3 perces élő demó (angol szöveg), B tervek. |
| `brief/ZSURI-ES-SZPONZOROK.md` | Kinek mit mutass, kérdések és válaszok. |
| `brief/CTF-POSZTOK.md` | A CTF szövegei (csak esemény chat), a szabályokkal. |
| `design/` | Design rendszer (Shiwaforce + apple-design alap, Potemkin brand réteg). |
| `docs/ARCHITECTURE.md` | Komponensek, osztályozás, shadow, lánc, API-k (angol). |
| `docs/DECISIONS.md` | Döntések docs linkkel és dátummal (2026-12-18). |
| `docs/WALLETS.md` | Testnet walletek címei. |
| `AGENTS.md`, `.cursor/` | Szabályok és Grok Build konfiguráció. |
| `cursor/00-INDITO-PROMPT.md` | **Ezt másolod be 12:00-kor.** |
| `cursor/01-...` - `cursor/11-...` | Számozott feladatok, párhuzamos felosztással. |
| `fuji-wallets.dev.vars` | Testnet kulcsok, gitignored. A CANARY kulcsa szándékosan bekerül az álcégbe, a többi soha. |

## Pfand vagy Potemkin

A Pfand az ajánlott elsődleges választás: mindkét zsűri-szimuláció azt tartotta esélyesebbnek az 1. helyre, és három díjra is reálisan lő. Döntsd el 12:00-kor a szervezők válaszai alapján. A Potemkint akkor válaszd, ha:
- a szervezők jóváhagyják a CTF-et, és a SpaceXSI emberei szerint rendben van az AUP-val;
- elfogadod, hogy a támadó agent kiszámíthatatlanabb, mint a Pfand determinisztikus demója.

A 02-es A spike a nyilvános CTF-et kapuzza, nem a választást.

## Fontos

Ma este csak terv, konfiguráció és testnet walletek készültek, alkalmazáskód nem.

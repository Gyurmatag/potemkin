# 11 - Csiszolás, README a zsűrinek, beadás

**Ki:** fő agent.

## 1. UI átnézés

- Az `apple-design` és a Shiwaforce design skill szerint, 1440x900-ban.
- A "Tilos" lista ellenőrzése (különösen: semmi fekete "hacker" doboz).
- A szövegek rövidek, tényszerűek.

## 2. README.md a gyökérben (angol)

A mostani magyar README a `docs/HU-README.md` lesz. Tartalma:
1. **Mi a Potemkin,** és a két élő URL.
2. **A probléma, forrásokkal:** GTIG (2026-11-16), a16z Big Ideas 2027 Part 2, Tracebit, Anthropic attack navigator (a pontos megfogalmazással), M-Trends 2026.
3. **Hogyan működik:** egy Mermaid ábra a kérésútvonalról.
4. **Szponzor-integrációk táblája,** linkekkel a kódra.
5. **Kutatási alap és létező megoldások** (Tracebit, Zscaler, Acalvio, Beelzebub, Galah is), a `brief/PITCH.md`-ből, a pozícionálással. A név tiszteletadás a 2005-ös "Potemkin Virtual Honeyfarm" előtt.
6. **Mi él és mi nem, őszintén:**
   - a heurisztikus harness-tipp
   - a demó-támadó `evm_send` toolja (nyíltan)
   - a hangcsali állapota
   - a Daytona hálózati izoláció mértéke a B spike szerint
   - a Daytona B terv, ha volt
7. **Biztonság és etika:**
   - csak védekezés
   - felhatalmazott CTF
   - AI-közlés
   - adatkezelés
8. **Szerződések** (`ThreatLedger`, `BountyVault`) címmel, Snowtrace linkkel, a két reporterrel.
9. **Hogyan készült:** a Grok Build valós szerepe (a saját commitjai és amit ténylegesen épített), a DONE fájlok. Csak ami igaz.

## 3. Beadás

- **Hol:** https://cursoraustria.com/submit. GitHub-belépés, a csapat **publikus** repója, néhány rövid kérdés a projektről és arról, hogyan készült Grok Builddel. Csapatonként egy beadás, **18:00-ig**; célzott időpont 17:30.
- **Demó:** vagy legfeljebb 2 perces pitch videó, vagy élő, működő demó. Terv: élő demó, plusz egy ≤2 perces tartalék videó a 17:00-s kódfagyasztás után.
- **Pontozás** (mindegyik 1-10): Agent capability 30%, Usefulness & impact 25%, Use of Grok Build 15%, Creativity 15%, Demo & pitch 15%. Kategóriánként egy zsűrikör, aztán a döntősök élőben pitchelnek.
- A repó publikus; létrehozás és push nem kér külön jóváhagyást (Gyuri, 2026-12-18).
- Előtte:
  - secret scan
  - a 01 "Kész, ha" szivárgás-ellenőrzése `clean`-t ad (semmit nem ír ki)
  - a `CTF-SOLUTION.md` sehol a historyban
- A CTF lezárása (`CTF_OPEN=false`) a hackathon után, Gyuri döntésére.

## Kész, ha

- [ ] Az angol README kész, a beadás megtörtént.

# 10 - Demó-előkészítés és főpróbák

**Ki:** fő agent, majd Gyurival együtt.

## Előkészítés

- **Warm pool:** `POOL_SIZE` sandbox kész.
- **OPERATOR egyenleg:** legalább 10 canaryre és 3 bounty-ra elég.
- **A támadó konténer:** buildelve, a terminál ablak a projektor jobb oldalán, világos profillal és nagy betűvel (fekete doboz ne legyen a projektoron).
- **A loop runner** fut a Macen (kb. 4 percenként egy támadás a büdzsén belül), a "Launch an attacker" gomb kipróbálva.
- **Az előző valódi futás** a konzolon az idejével felcímkézve elérhető (B terv, ha az élő futás 1:40-ig nem ér a lánc-jelenetig).
- **A demó útvonalai** a falu cache-ében előre bemelegítve.
- **Hangcsali (csak Mazeddel):** a telefonszám kipróbálva.
- **A Theater:** szűrő a `X-Potemkin-Demo` munkamenetekre, hogy a saját támadónk kiemelhető legyen.

## Ellenőrzőlista minden főpróbához

- [ ] Mindkét `/status` zöld.
- [ ] A Daytona sandbox-lista tiszta (nincs ottmaradt sandbox).
- [ ] A Snowtrace fül nyitva a ThreatLedgerrel (csak ha a Team1 kéri).
- [ ] Az OPERATOR AVAX és EURC egyenlege elég a következő 10 canaryre.
- [ ] A wifi és a hotspot kipróbálva.

## Főpróbák

- Legalább 3 teljes futás a `brief/DEMO.md` szerint, a helyszínen.
- Az időket és a hibákat a STATUS.md-be írd.

## Felvétel

Egy teljes, valódi mai futás képernyőfelvétele a `brief/backup/`-ba (gitignored). Csak végső esetre, és ezt kimondjuk.

## Kész, ha

- [ ] 3 sikeres főpróba, a backup felvétel megvan.

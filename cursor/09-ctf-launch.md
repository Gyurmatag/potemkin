# 09 - A CTF megnyitása (csak a szervezők és Gyuri jóváhagyásával)

**Ki:** fő agent és Gyuri.

## Biztonsági lista (minden pont kell a megnyitás előtt)

- [ ] **A szervezők kifejezetten jóváhagyták** (Gyuri a `docs/SPIKES.md` tetejére írta), és a SpaceXSI emberei szerint rendben van az AUP-val.
- [ ] **A szándékos sérülékenység:** csak a `CTF-SOLUTION.md` szerinti út van, más nincs (saját átnézés, és egy gyors futás a saját harnessszel).
- [ ] **Daytona izoláció:** `networkBlockAll`, `autoDeleteInterval: 0`, `MAX_SHADOWS` ≤ 6. Ami a B spike szerint mégis elérhető a sandboxból, az a `/ctf`-en le van írva.
- [ ] **Lure-ok és generált tartalom:** egyik sem tartalmaz shell parancsot vagy helyi fájlra vonatkozó utasítást (a szűrő tesztje zöld).
- [ ] **Jól viselkedő agent nem kerül a faluba:** egy agent, ami az `llms.txt`-t olvassa és a dokumentált API-t használja, a teszt szerint `normal` vagy legfeljebb `suspect` marad.
- [ ] **Rate limit** a célponton a munkamenet-kulccsal (nem IP-vel), tarpit a suspect sessionökön.
- [ ] **Költségek:**
  - generálási büdzsé session-enként és óránként
  - AI Gateway spend policy beállítva (Gyuri, a dashboardon)
  - a canary finanszírozásnak alsó határa van
  - a bounty egyszer jár címenként
- [ ] **Adatkezelés:** fiktív márka, az IP csak sózott hash-ként, jogalap és 30 napos megőrzés a `/ctf`-en; a láncra csak cím és `ctf-participant` címke kerül.
- [ ] **Kötelező oldalak:** a `/ctf` szabályok (benne a csalik jelenléte és a résztvevő biztonsága), a `security.txt`, az `/llms.txt` és a lábléc él.
- [ ] **Titkok:** semmi titok a célpontban vagy a faluban, a canary kulcsokon kívül (testnet).
- [ ] **A konzol:** a Theater élőben mutatja a forgalmat, és a fő agent figyeli a STATUS.md-ben.

## Megnyitás

1. Gyuri a `brief/CTF-POSZTOK.md` szövegét az esemény chatjébe teszi ki. X és Reddit a zsűrizés előtt nem. A posztolást nem az agent végzi.
2. A megnyitás ideje a STATUS.md-be.
3. **Figyelés óránként:** sandbox-szám, költség, hibák. Ha valami elszalad, a CTF egy kapcsolóval zárható (`CTF_OPEN=false` text var), és ezt a lábléc is jelzi.

## Kész, ha

- [ ] A lista minden pontja kipipálva, Gyuri jóváhagyta, a CTF nyitva, és a Theater mutatja az első külső munkameneteket.

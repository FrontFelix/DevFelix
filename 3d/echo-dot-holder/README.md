# Echo Dot 2 vägguttagshållare

Parametrisk, 3D-printbar hållare som hänger på en USB-laddare i ett svenskt
vägguttag (Schuko/CEE 7) och bär en Echo Dot 2:a gen plus ett dolt
ESP32-C3 SuperMini. Printer: Bambu Lab A1 mini. Material: PETG.

## Status: steg 1, passformstest för laddarkragen

| Fil | Vad |
|---|---|
| `echo_dot_holder.FCMacro` | FreeCAD 1.0-makro. Skapar `EchoDotHolder.FCStd` med Spreadsheet `Params` och kragen, och exporterar `stl/charger_collar.stl`. |
| `gen_fit_test_stl.py` | Samma krage utan FreeCAD (bara numpy). Gör en *toleranskam* med tre ringar. |
| `stl/charger_fit_test_tol0.20/0.30/0.40.stl` | Toleranskam med preliminära mått (42 × 42 mm, r 6). **Uppdatera måtten innan du printar.** |

Ringarna märks med 1, 2 eller 3 spår på ovankanten: 1 spår = 0,2 mm spel,
2 spår = 0,3 mm och 3 spår = 0,4 mm.

### Gör så här
1. Mät laddaren (se listan nedan).
2. Antingen: kör makrot i FreeCAD, ändra `charger_*` i `Params`, Ctrl+R
   och kör makrot igen för ny STL.
   Eller: `python3 gen_fit_test_stl.py --width 44.5 --height 38 --corner 5`.
3. Printa de tre ringarna, cirka 5 g och 15 min styck.
4. Trä dem på laddaren medan den sitter i uttaget. Välj den som glider på
   lätt men inte glappar, och rapportera vilken (antal spår).

## Printinställningar (PETG, A1 mini)

| | Testring | Hela hållaren |
|---|---|---|
| Orientering | Liggande, kragens axel vertikal (ringen platt mot plattan) | Bakplattan (väggsidan) mot byggplattan |
| Lagerhöjd | 0,20 mm | 0,16 mm (snyggare rundningar), annars 0,20 |
| Väggar | 5 perimetrar (≈ 2 mm, alltså massiv vägg) | 4 perimetrar |
| Infill | spelar ingen roll (väggen är massiv) | 20 % gyroid |
| Stöd | Av | Av |
| Övrigt | Texturerad PEI, lim eller inget | Brim av, Z-söm på väggsidan |

**Varför liggande?** Kragens innerkontur blir då en exakt lagerprofil, så
måttet i XY (det som avgör passformen) är det printern är bäst på.
Inga överhäng, och lagren går runt laddaren, så ringen tål att tryckas på
utan att spricka längs lagergränserna. Hela hållaren designas på samma sätt:
väggsidan är plan och ligger mot plattan, alla fack öppnar uppåt eller utåt,
och överhäng hålls under 45° så att det printas utan stöd.

PETG klarar cirka 70–80 °C (glasomvandling), med god marginal mot en
USB-laddare (oftast 40–55 °C). Ventilationsspalterna kommer i steg 2.

## Att mäta och fylla i i `Params`

Mät med skjutmått, med laddaren **isatt i uttaget** när det gäller avstånden.

**Laddaren (behövs nu, för testbiten)**
1. `charger_width`: kroppens bredd, horisontellt.
2. `charger_height`: kroppens höjd, vertikalt.
3. `charger_corner_r`: hörnradie (jämför mot ett mynt eller en radiemall).
   Rund laddare: sätt den till halva bredden.
4. `charger_depth`: hur långt kroppen sticker ut från uttagets täckplatta.
5. Blir laddaren smalare eller koniskare utåt? Mät bredd och höjd både
   nära väggen och längst ut.
6. Var sitter USB-portarna (framsida/undersida) och hur långt från väggen?
   Har den en lysdiod?

**Uttaget**
7. Täckplattans yttermått och tjocklek (hur långt den sticker ut från väggen).
8. Dubbeluttag: c/c-avstånd mellan uttagen (vanligtvis 71 mm), och om det
   sitter horisontellt eller vertikalt.

**Echo Dot**
9. `dot_diameter` och `dot_height` (kontrollera 84 / 32).
10. `dot_port_angle`: var micro-USB- och AUX-uttaget sitter, i grader från
    nedåt när Dotten står i vertical-läget.
11. `dot_port_height`: portens mitt, mätt från undersidan.

**Kablar**
12. Micro-USB- och USB-C-kontakternas kåpor: längd, bredd och tjocklek. Är
    de vinklade?
13. Kabeldiameter.

**ESP32-C3 SuperMini**
14. Kontrollera 22,5 × 18 × 5 mm och på vilken kortände antennen sitter.

# Handoff

## 1. Mål
En enkel, snygg mobilsida för fotbollslaget NOL IK. Spelarna kan se pinneligan, böter (i bärs), senaste resultat och regler, och söka på sitt namn. En lösenordsskyddad adminsida används för att redigera allt. Sidan är statisk (ingen byggprocess) i mappen `fotboll/` i repot DevFelix.

## 2. Vad vi har gjort
**Klart och testat live** (Playwright, iPhone 13-vy, inga konsolfel):
- Spelarvyer: Hem (resultatkort, sök, statistik, topp 3, senaste böter, tidigare matcher), Pinne (tabell med filter Totalt/Träning/Match), Böter (skuldlista, logg), Regler. Spelarkort som öppnas när man trycker på en spelare.
- Admin: skapa och logga in med lösenord, spelare (lägg till, byt namn, ta bort), pinneomgångar (+/− per spelare, redigera, ta bort), böter (snabbval, egen anledning, +/− på skulden, ta bort), resultat, regler, lagnamn, byt lösenord, export/import, ny säsong.
- Designen bytt från röd till blå accent (`--accent #2158E8`). Spacing- och storlekssystem: kontroller 48 px, små knappar och ikonknappar 36 px (uppmätt i alla adminflikar). Alla inline-stilar borttagna.
- Standardlagnamn "NOL IK" (titel, logga, välkomstkort, resultatformulär).
- Mål & assist per match (Admin → Resultat, steppers per spelare, redigera match genom att trycka på den). Ny flik **Statistik** (V/O/F, mål för–emot, Mål/Assist/Poäng-lista). Målskyttar visas i resultatkortet; mål/assist i spelarkort och sök.
- Admin → **Dela**: 9:16-bilder (1080×1920, canvas) för Pinneligan, Skytteliga, Böter, Senaste match. "Dela" = navigator.share (telefonens delningsmeny → Snapchat), annars nedladdning. "Spara bild" laddar ner.

**Klart men otestat:**
- Synk via Firebase Realtime Database (`DATABASE_URL` i `config.js`). Koden finns (GET/PUT på `/lag.json`), men ingen riktig databas har testats.
- Export/import av JSON har inte klickats igenom i testet.
- Delningsmenyn på en riktig iPhone/Android (headless har ingen navigator.share – bara nedladdnings-reserven är testad).

**Påbörjat:** inget

## 3. Beslut och varför
- **Vanlig HTML/CSS/JS utan ramverk:** repot är en statisk sida (troligen GitHub Pages) utan byggsteg. Det är enklast att hosta.
- **Inte shadcn:** användaren föreslog det "om det behövs". shadcn kräver React, Tailwind och ett byggsteg, och sidan klarar sig utan. Det är avrått men inte uteslutet.
- **Data:** localStorage som reserv, med valfri Firebase REST för delad data. Utan databas ser spelarna inte adminens ändringar.
- **Lösenord:** SHA-256-hash i datan, sätts första gången. Det skyddar bara gränssnittet, inte databasen.
- **Böter:** en lista med poster där ett negativt belopp betyder betalt. Skulden är summan.
- **Färger:** bildens hex-koder stod vid fel färger, så färgerna är tagna från hur de ser ut. Användaren bad sedan att ta bort rött och använda blått.

## 4. Var vi ska fortsätta
Användaren testar statistik + delningsbilder. Sedan: deploy till Vercel (Root Directory `fotboll`, Framework Other) – fråga om branchen ska mergas till `main` först. Vänta på återkoppling från användaren på designen med NOL IK och blått. Nästa troliga steg är att koppla Firebase: användaren skapar en Realtime Database, sätter reglerna och klistrar in URL:en i `fotboll/config.js`. Testa sedan att en ändring i admin syns i en annan webbläsare.

## 5. Vad du behöver veta
- Helsidesbilder i Playwright visar den fasta menyn och den sticky toppraden mitt på sidan. Det kommer bara av hur bilden tas, det är inget fel. Använd skärmbilder av bara viewporten för att bedöma.
- Data som redan finns i localStorage eller databasen behåller sitt sparade `teamName`. Standardvärdet "NOL IK" gäller bara ny eller tom data.
- Inga röda färger någonstans – inte heller emojis (🅰️ byttes mot text i delningsbilden).
- Gamla `test.js` i scratchpad är föråldrat (använder borttagna `#resultForm`); använd `test2.js`.
- `crypto.subtle` kräver https eller localhost. Annars används en svagare reservhash.
- En stop-hook kräver live-verifiering i webbläsare efter varje UI-ändring.

## 6. Filer och kommandon
- `fotboll/index.html`, `fotboll/style.css`, `fotboll/app.js`, `fotboll/config.js`, `fotboll/README.md`
- Kör: `cd fotboll && python3 -m http.server 8765` och öppna sedan http://localhost:8765/
- Test: Playwright-skript i scratchpad (`test2.js` = hela flödet inkl. statistik/dela, `sizes.js`, `name.js`). De ingår inte i repot. `node test.js <scratchpad>` kör hela admin- och spelarflödet.
- Branch: `claude/confident-babbage-hs1ooj`

## 7. Öppna frågor
- Ska Firebase sättas upp? Vem gör det?
- Är pinnefördelningen 3-2-1 (träning) och 5-3-1 (match) och bötesbeloppen rätt? De är antagna standardtexter som går att redigera i admin.
- Vill användaren ha en logga för NOL IK i stället för den blå rutan?

## 8. Användarens preferenser
- Svenska i gränssnittet. Enkelt, cleant och snyggt, byggt för mobilen först.
- Blått, inget rött. Svart och puderblått är okej.
- Jämn design: konsekvent padding, margin och knappstorlekar.
- Böter räknas i bärs.
- shadcn bara om det verkligen behövs.
- Vill dela bilder (t.ex. ställning) till lagets Snapchat-grupp.
- Hosting: lutar åt Vercel (gratis `*.vercel.app`), ingen betald domän just nu.

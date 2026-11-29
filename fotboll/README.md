# Lagsida – fotboll

En mobilanpassad lagsida med pinneliga, böter (i bärs), resultat och regler. Den har också en adminsida.

- **Spelare** (`index.html`): Hem, Pinne, Böter, Regler. Du kan söka på ditt namn och trycka på en spelare för att se hens pinnar och böter.
- **Admin** (låsikonen uppe till höger, eller `#/admin`): Första gången du öppnar den väljer du ett lösenord. Sedan kan du lägga till och ta bort spelare, mata in pinneomgångar, lägga till böter, höja/sänka skulder, lägga in resultat, ändra regler och lagnamn, exportera/importera data och starta en ny säsong.

## Delad data (viktigt)
Utan databas sparas allt bara i den webbläsare som admin använder. Så här gör du för att alla spelare ska se samma data:
1. Skapa ett gratis projekt på console.firebase.google.com och lägg till en **Realtime Database**.
2. Under *Rules* sätter du `{ "rules": { ".read": true, ".write": true } }`.
3. Klistra in databasens URL i `config.js` (`DATABASE_URL`).

Obs: lösenordet skyddar bara gränssnittet. Med öppna skrivregler kan någon som är tekniskt kunnig skriva till databasen direkt. Det räcker för ett lag, men lägg inget känsligt där.
